"""The UnderCover backend."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request

from backend.database import Database

DATABASE_PATH = Path(__file__).resolve().with_name("undercover.sqlite3")


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Open the local claims database for the app lifetime."""
    application.state.database = Database(DATABASE_PATH)
    yield
    application.state.database.close()


def get_database(request: Request) -> Database:
    """Return the app's SQLite database."""
    return request.app.state.database


app = FastAPI(title="UnderCover", lifespan=lifespan)
DatabaseDependency = Annotated[Database, Depends(get_database)]


@app.get("/api/health", operation_id="health")
def health() -> dict[str, str]:
    """Check that the backend is running."""
    return {"status": "ok"}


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
