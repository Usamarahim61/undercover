"""SQLite storage for UnderCover claims."""

import json
import sqlite3
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"


def read_json(path: Path) -> Any:
    """Read one JSON seed file."""
    return json.loads(path.read_text(encoding="utf-8"))


def encode(value: Any) -> str:
    """Encode a seed record for SQLite."""
    return json.dumps(value, ensure_ascii=False)


class Database:
    """Load UnderCover seed data and serve claim records."""

    def __init__(self, path: str | Path, data_dir: Path = DATA_DIR) -> None:
        """Open a database and load its seed data."""
        self.connection = sqlite3.connect(str(path), check_same_thread=False)
        self.connection.row_factory = sqlite3.Row
        self.connection.execute("PRAGMA foreign_keys = ON")
        self.initialize(data_dir)

    def initialize(self, data_dir: Path) -> None:
        """Create the schema and load the business seed files."""
        self.connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS customers (
                customer_id TEXT PRIMARY KEY,
                data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS plans (
                plan_id TEXT PRIMARY KEY,
                data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS policies (
                policy_id TEXT PRIMARY KEY,
                customer_id TEXT NOT NULL REFERENCES customers(customer_id)
                    ON DELETE RESTRICT,
                data TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS policies_customer_id_idx
                ON policies(customer_id);
            CREATE TABLE IF NOT EXISTS claims (
                claim_id TEXT PRIMARY KEY,
                policy_id TEXT NOT NULL REFERENCES policies(policy_id)
                    ON DELETE RESTRICT,
                customer_id TEXT NOT NULL REFERENCES customers(customer_id)
                    ON DELETE RESTRICT,
                queue_order INTEGER NOT NULL UNIQUE,
                data TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS claims_policy_id_idx ON claims(policy_id);
            CREATE INDEX IF NOT EXISTS claims_customer_id_idx ON claims(customer_id);
            CREATE TABLE IF NOT EXISTS handlers (
                handler_id TEXT PRIMARY KEY,
                data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS company (
                company_id INTEGER PRIMARY KEY CHECK (company_id = 1),
                data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS policy_wording (
                wording_id INTEGER PRIMARY KEY CHECK (wording_id = 1),
                content TEXT NOT NULL
            );
            """
        )
        for customer in read_json(data_dir / "customers.json"):
            self.connection.execute(
                "INSERT OR IGNORE INTO customers VALUES (?, ?)",
                (customer["customer_id"], encode(customer)),
            )
        plans = read_json(data_dir / "plans.json")
        for plan in plans["plans"]:
            self.connection.execute(
                "INSERT OR IGNORE INTO plans VALUES (?, ?)",
                (plan["plan"], encode(plan)),
            )
        for policy in read_json(data_dir / "policies.json"):
            self.connection.execute(
                "INSERT OR IGNORE INTO policies VALUES (?, ?, ?)",
                (policy["policy_id"], policy["customer_id"], encode(policy)),
            )
        for order, claim in enumerate(read_json(data_dir / "claims.json")):
            self.connection.execute(
                "INSERT OR IGNORE INTO claims VALUES (?, ?, ?, ?, ?)",
                (
                    claim["claim_id"],
                    claim["policy_id"],
                    claim["customer_id"],
                    order,
                    encode(claim),
                ),
            )
        for handler in read_json(data_dir / "handlers.json"):
            self.connection.execute(
                "INSERT OR IGNORE INTO handlers VALUES (?, ?)",
                (handler["handler_id"], encode(handler)),
            )
        self.connection.execute(
            "INSERT OR IGNORE INTO company VALUES (1, ?)",
            (encode(read_json(data_dir / "company.json")),),
        )
        self.connection.execute(
            "INSERT OR IGNORE INTO policy_wording VALUES (1, ?)",
            ((data_dir / "policy_wording.md").read_text(encoding="utf-8"),),
        )
        self.connection.commit()

    def list_claims(self) -> list[dict[str, Any]]:
        """Return the queue in its seeded order."""
        rows = self.connection.execute(
            """
            SELECT claims.data, customers.data AS customer_data
            FROM claims JOIN customers USING (customer_id)
            ORDER BY claims.queue_order
            """
        ).fetchall()
        claims = []
        for row in rows:
            claim = json.loads(row["data"])
            customer = json.loads(row["customer_data"])
            claims.append(
                {
                    "claim_id": claim["claim_id"],
                    "customer_name": customer["name"],
                    "claim_type": claim["claim_type"],
                    "submitted_on": claim["submitted_on"],
                    "summary": claim["summary"],
                    "amount_claimed": claim["amount_claimed"],
                    "status": "waiting",
                }
            )
        return claims

    def get_claim(self, claim_id: str) -> dict[str, Any] | None:
        """Return a claim with its policy and customer context."""
        row = self.connection.execute(
            """
            SELECT claims.data, policies.data AS policy_data,
                   customers.data AS customer_data
            FROM claims
            JOIN policies USING (policy_id)
            JOIN customers USING (customer_id)
            WHERE claims.claim_id = ?
            """,
            (claim_id,),
        ).fetchone()
        if row is None:
            return None
        claim = json.loads(row["data"])
        policy = json.loads(row["policy_data"])
        customer = json.loads(row["customer_data"])
        plan_row = self.connection.execute(
            "SELECT data FROM plans WHERE plan_id = ?", (policy["plan"],)
        ).fetchone()
        wording_row = self.connection.execute(
            "SELECT content FROM policy_wording WHERE wording_id = 1"
        ).fetchone()
        if plan_row is None or wording_row is None:
            raise RuntimeError("The required policy context is missing")
        return {
            **claim,
            "status": "waiting",
            "customer": customer,
            "policy": policy,
            "plan": json.loads(plan_row["data"]),
            "policy_wording": wording_row["content"],
        }

    def close(self) -> None:
        """Close the SQLite connection."""
        self.connection.close()
