"""The UnderCover backend."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Request
from pydantic import BaseModel, Field

from agent.main import run as run_claim_agent
from backend.database import Database

DATABASE_PATH = Path(__file__).resolve().with_name("undercover.sqlite3")
INSTRUCTIONS_PATH = Path(__file__).resolve().parents[1] / "agent" / "instructions.md"


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Open the local claims database for the app lifetime."""
    owns_database = not hasattr(application.state, "database")
    if owns_database:
        application.state.database = Database(DATABASE_PATH)
    yield
    if owns_database:
        application.state.database.close()


def get_database(request: Request) -> Database:
    """Return the app's SQLite database."""
    return request.app.state.database


def run_agent_task(claim_id: str, thread_id: str, database: Database) -> None:
    """Run the claim agent and release its reservation when it finishes."""
    try:
        run_claim_agent(claim_id, thread_id)
    finally:
        database.finish_agent_run(claim_id)


app = FastAPI(title="UnderCover", lifespan=lifespan)
DatabaseDependency = Annotated[Database, Depends(get_database)]


class DecisionInput(BaseModel):
    """A claim decision from the agent."""

    action: Literal["approve", "decline", "refer"]
    payout: float = Field(ge=0)
    reason: str = Field(min_length=1)
    policy_section: str = Field(min_length=1)


class ActivityInput(BaseModel):
    """One step in the agent activity feed."""

    message: str = Field(min_length=1)


class SignOffInput(BaseModel):
    """A handler sign-off for an over-limit payout."""

    handler_id: str = Field(min_length=1)


class PaymentInput(BaseModel):
    """A simulated payment request."""

    amount: float = Field(gt=0)


@app.get("/api/health", operation_id="health")
def health() -> dict[str, str]:
    """Check that the backend is running."""
    return {"status": "ok"}


@app.get("/api/instructions", operation_id="get_instructions")
def get_instructions() -> dict[str, str]:
    """Read the UnderCover Agent instructions."""
    return {"instructions": INSTRUCTIONS_PATH.read_text(encoding="utf-8")}


@app.get("/api/claims", operation_id="list_claims")
def list_claims(database: DatabaseDependency) -> list[dict[str, object]]:
    """List the claims in queue order."""
    return database.list_claims()


@app.get("/api/claims/{claim_id}", operation_id="get_claim")
def get_claim(claim_id: str, database: DatabaseDependency) -> dict[str, object]:
    """Read a claim and its policy context."""
    claim = database.get_claim(claim_id)
    if claim is None:
        raise HTTPException(status_code=404, detail="Claim not found")
    return claim


@app.get("/api/handlers", operation_id="list_handlers")
def list_handlers(database: DatabaseDependency) -> list[dict[str, object]]:
    """List handlers who can sign off a payout."""
    return database.list_handlers()


@app.post("/api/claims/{claim_id}/run", status_code=202, operation_id="run_agent")
def run_agent(
    claim_id: str,
    background_tasks: BackgroundTasks,
    database: DatabaseDependency,
) -> dict[str, str]:
    """Queue one agent run for a waiting claim."""
    try:
        database.reserve_agent_run(claim_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    background_tasks.add_task(run_agent_task, claim_id, str(uuid4()), database)
    return {"status": "queued"}


@app.post("/api/claims/{claim_id}/start", operation_id="start_claim")
def start_claim(claim_id: str, database: DatabaseDependency) -> dict[str, str]:
    """Start agent work on a waiting claim."""
    try:
        database.start_claim(claim_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return {"status": "in_progress"}


@app.post("/api/claims/{claim_id}/activity", operation_id="log_activity")
def log_activity(
    claim_id: str, activity: ActivityInput, database: DatabaseDependency
) -> dict[str, str]:
    """Record an agent activity step."""
    try:
        database.log_activity(claim_id, activity.message)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return {"status": "recorded"}


@app.post("/api/claims/{claim_id}/decision", operation_id="record_decision")
def record_decision(
    claim_id: str, decision: DecisionInput, database: DatabaseDependency
) -> dict[str, str]:
    """Save the agent's decision and its policy explanation."""
    if decision.action != "approve" and decision.payout != 0:
        raise HTTPException(
            status_code=422, detail="Declined and referred claims must have no payout"
        )
    try:
        status = database.record_decision(claim_id, decision.model_dump())
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return {"status": status}


@app.post("/api/claims/{claim_id}/sign-off", operation_id="sign_off_claim")
def sign_off_claim(
    claim_id: str, sign_off: SignOffInput, database: DatabaseDependency
) -> dict[str, str]:
    """Record a handler's sign-off for an over-limit payout."""
    try:
        database.sign_off(claim_id, sign_off.handler_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except PermissionError as error:
        raise HTTPException(status_code=403, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return {"status": "decided"}


@app.post("/api/claims/{claim_id}/pay", operation_id="pay_claim")
def pay_claim(
    claim_id: str, payment: PaymentInput, database: DatabaseDependency
) -> dict[str, object]:
    """Record a simulated payment for an approved claim."""
    try:
        database.record_payment(claim_id, payment.amount)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except PermissionError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return {"status": "simulated", "amount": round(payment.amount, 2)}
