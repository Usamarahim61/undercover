"""SQLite storage for UnderCover claims."""

import json
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from threading import RLock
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
        self.lock = RLock()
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
                data TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'waiting' CHECK (
                    status IN (
                        'waiting', 'in_progress', 'waiting_for_signoff', 'decided'
                    )
                ),
                decision TEXT,
                signed_off_by TEXT REFERENCES handlers(handler_id) ON DELETE RESTRICT,
                payment_status TEXT NOT NULL DEFAULT 'not_requested'
                    CHECK (payment_status IN ('not_requested', 'simulated')),
                payment_amount REAL,
                run_requested INTEGER NOT NULL DEFAULT 0 CHECK (run_requested IN (0, 1))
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
            CREATE TABLE IF NOT EXISTS activity (
                activity_id INTEGER PRIMARY KEY,
                claim_id TEXT NOT NULL REFERENCES claims(claim_id) ON DELETE CASCADE,
                message TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS activity_claim_id_idx
                ON activity(claim_id, activity_id);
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
                """INSERT OR IGNORE INTO claims
                (claim_id, policy_id, customer_id, queue_order, data)
                VALUES (?, ?, ?, ?, ?)""",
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
        self._add_claim_columns()
        self.connection.execute(
            "INSERT OR IGNORE INTO company VALUES (1, ?)",
            (encode(read_json(data_dir / "company.json")),),
        )
        self.connection.execute(
            "INSERT OR IGNORE INTO policy_wording VALUES (1, ?)",
            ((data_dir / "policy_wording.md").read_text(encoding="utf-8"),),
        )
        self.connection.commit()

    def _add_claim_columns(self) -> None:
        """Add workflow columns to an existing pilot database."""
        columns = {
            row["name"]
            for row in self.connection.execute("PRAGMA table_info(claims)").fetchall()
        }
        additions = {
            "status": "TEXT NOT NULL DEFAULT 'waiting' CHECK "
            "(status IN ('waiting', 'in_progress', 'waiting_for_signoff', 'decided'))",
            "decision": "TEXT",
            "signed_off_by": "TEXT REFERENCES handlers(handler_id) ON DELETE RESTRICT",
            "payment_status": "TEXT NOT NULL DEFAULT 'not_requested' CHECK "
            "(payment_status IN ('not_requested', 'simulated'))",
            "payment_amount": "REAL",
            "run_requested": "INTEGER NOT NULL DEFAULT 0 CHECK "
            "(run_requested IN (0, 1))",
        }
        for name, definition in additions.items():
            if name not in columns:
                self.connection.execute(
                    f"ALTER TABLE claims ADD COLUMN {name} {definition}"
                )

    def list_claims(self) -> list[dict[str, Any]]:
        """Return the queue in its seeded order."""
        rows = self.connection.execute(
            """
            SELECT claims.data, customers.data AS customer_data, claims.status,
                   claims.run_requested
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
                    "status": row["status"],
                    "run_requested": bool(row["run_requested"]),
                }
            )
        return claims

    def get_claim(self, claim_id: str) -> dict[str, Any] | None:
        """Return a claim with its policy and customer context."""
        row = self.connection.execute(
            """
            SELECT claims.data, policies.data AS policy_data,
                   customers.data AS customer_data, claims.status,
                   claims.decision, claims.signed_off_by,
                   claims.payment_status, claims.payment_amount,
                   claims.run_requested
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
        activities = self.connection.execute(
            "SELECT message, created_at FROM activity "
            "WHERE claim_id = ? ORDER BY activity_id",
            (claim_id,),
        ).fetchall()
        decision = json.loads(row["decision"]) if row["decision"] is not None else None
        return {
            **claim,
            "status": row["status"],
            "customer": customer,
            "policy": policy,
            "plan": json.loads(plan_row["data"]),
            "policy_wording": wording_row["content"],
            "decision": decision,
            "signed_off_by": row["signed_off_by"],
            "payment_status": row["payment_status"],
            "payment_amount": row["payment_amount"],
            "run_requested": bool(row["run_requested"]),
            "activities": [dict(activity) for activity in activities],
        }

    def list_handlers(self) -> list[dict[str, Any]]:
        """Return the claim handlers."""
        rows = self.connection.execute(
            "SELECT data FROM handlers ORDER BY handler_id"
        ).fetchall()
        return [json.loads(row["data"]) for row in rows]

    def start_claim(self, claim_id: str) -> None:
        """Move a waiting claim into agent work."""
        with self.lock, self.connection:
            claim = self._claim_row(claim_id)
            if claim is None:
                raise LookupError("Claim not found")
            if claim["status"] != "waiting":
                raise ValueError("Claim is not waiting")
            cursor = self.connection.execute(
                "UPDATE claims SET status = 'in_progress' "
                "WHERE claim_id = ? AND status = 'waiting'",
                (claim_id,),
            )
            if cursor.rowcount != 1:
                raise ValueError("Claim is not waiting")
            self._add_activity(claim_id, "Agent started working on the claim.")

    def reserve_agent_run(self, claim_id: str) -> None:
        """Reserve one agent run for a waiting claim."""
        with self.lock, self.connection:
            claim = self._claim_row(claim_id)
            if claim is None:
                raise LookupError("Claim not found")
            if claim["status"] != "waiting" or claim["run_requested"]:
                raise ValueError("Claim is not available to run")
            self.connection.execute(
                "UPDATE claims SET run_requested = 1 WHERE claim_id = ?",
                (claim_id,),
            )
            self._add_activity(claim_id, "Agent run queued.")

    def finish_agent_run(self, claim_id: str) -> None:
        """Release the agent run reservation and return unfinished work to waiting."""
        with self.lock, self.connection:
            claim = self._claim_row(claim_id)
            if claim is None:
                raise LookupError("Claim not found")
            status = claim["status"]
            if status == "in_progress" and claim["decision"] is None:
                status = "waiting"
                self._add_activity(claim_id, "Agent run ended before a decision.")
            self.connection.execute(
                "UPDATE claims SET status = ?, run_requested = 0 WHERE claim_id = ?",
                (status, claim_id),
            )

    def log_activity(self, claim_id: str, message: str) -> None:
        """Add an activity entry while a claim is in progress."""
        with self.lock, self.connection:
            self._require_status(claim_id, "in_progress")
            self._add_activity(claim_id, message)

    def record_decision(self, claim_id: str, decision: dict[str, Any]) -> str:
        """Save the agent decision and set its queue state."""
        with self.lock, self.connection:
            self._require_status(claim_id, "in_progress")
            limit = self.connection.execute(
                "SELECT data FROM company WHERE company_id = 1"
            ).fetchone()
            if limit is None:
                raise RuntimeError("Company settings are missing")
            approval_limit = json.loads(limit["data"])["payout_approval_limit"]
            status = (
                "waiting_for_signoff"
                if decision["action"] == "approve"
                and decision["payout"] > approval_limit
                else "decided"
            )
            self.connection.execute(
                "UPDATE claims SET status = ?, decision = ? WHERE claim_id = ?",
                (status, encode(decision), claim_id),
            )
            self._add_activity(
                claim_id,
                "Decision recorded: "
                f"{decision['action']} for ${decision['payout']:,.2f}.",
            )
            return status

    def sign_off(self, claim_id: str, handler_id: str) -> None:
        """Record an eligible handler's approval of a high payout."""
        with self.lock, self.connection:
            handler_row = self.connection.execute(
                "SELECT data FROM handlers WHERE handler_id = ?", (handler_id,)
            ).fetchone()
            if handler_row is None:
                raise LookupError("Handler not found")
            handler = json.loads(handler_row["data"])
            if not handler["can_approve_over_limit"]:
                raise PermissionError("Handler cannot approve an over-limit payout")
            claim = self._claim_row(claim_id)
            if claim is None:
                raise LookupError("Claim not found")
            if claim["status"] != "waiting_for_signoff":
                raise ValueError("Claim is not waiting for sign-off")
            self.connection.execute(
                "UPDATE claims SET signed_off_by = ?, status = 'decided' "
                "WHERE claim_id = ?",
                (handler_id, claim_id),
            )
            self._add_activity(claim_id, f"Payout signed off by {handler['name']}.")

    def record_payment(self, claim_id: str, amount: float) -> None:
        """Record a simulated payment after approval and required sign-off."""
        with self.lock, self.connection:
            claim = self._claim_row(claim_id)
            if claim is None:
                raise LookupError("Claim not found")
            if claim["decision"] is None:
                raise ValueError("Claim has no decision")
            decision = json.loads(claim["decision"])
            if decision["action"] != "approve":
                raise ValueError("Only approved claims can be paid")
            if round(amount, 2) != round(decision["payout"], 2):
                raise ValueError("Payment amount must match the approved payout")
            if claim["status"] == "waiting_for_signoff":
                raise PermissionError("Handler sign-off is required before payment")
            if claim["status"] != "decided":
                raise ValueError("Claim is not ready for payment")
            if claim["payment_status"] != "not_requested":
                raise ValueError("Payment was already recorded")
            self.connection.execute(
                "UPDATE claims SET payment_status = 'simulated', payment_amount = ? "
                "WHERE claim_id = ?",
                (round(amount, 2), claim_id),
            )
            self._add_activity(
                claim_id, f"Simulated payment recorded for ${amount:,.2f}."
            )

    def _claim_row(self, claim_id: str) -> sqlite3.Row | None:
        """Return a claim workflow row."""
        return self.connection.execute(
            "SELECT * FROM claims WHERE claim_id = ?", (claim_id,)
        ).fetchone()

    def _require_status(self, claim_id: str, status: str) -> sqlite3.Row:
        """Return a claim in the required state."""
        claim = self._claim_row(claim_id)
        if claim is None:
            raise LookupError("Claim not found")
        if claim["status"] != status:
            raise ValueError(f"Claim must be {status.replace('_', ' ')}")
        return claim

    def _add_activity(self, claim_id: str, message: str) -> None:
        """Persist one timestamped activity entry."""
        self.connection.execute(
            "INSERT INTO activity (claim_id, message, created_at) VALUES (?, ?, ?)",
            (claim_id, message, datetime.now(UTC).isoformat()),
        )

    def close(self) -> None:
        """Close the SQLite connection."""
        self.connection.close()
