"""The UnderCover Agent."""

import json
import os
from http import HTTPStatus
from uuid import uuid4

import httpx
from dotenv import load_dotenv
from langchain.agents import create_agent
from langchain_core.language_models import BaseChatModel
from langchain_core.tools import BaseTool, tool
from langchain_openai import ChatOpenAI
from pydantic import SecretStr

load_dotenv(override=True)

BACKEND_URL = os.getenv("UNDERCOVER_BACKEND_URL", "http://localhost:8000")
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "openai/gpt-6-luna"


def backend() -> httpx.Client:
    """Return a client for the UnderCover backend."""
    return httpx.Client(base_url=BACKEND_URL, timeout=30)


def response_text(response: httpx.Response) -> str:
    """Return a compact JSON API response."""
    response.raise_for_status()
    return json.dumps(response.json(), ensure_ascii=False)


@tool
def start_work(claim_id: str) -> str:
    """Start work on a waiting claim."""
    with backend() as client:
        response = client.post(f"/api/claims/{claim_id}/start")
    return response_text(response)


@tool
def read_claim(claim_id: str) -> str:
    """Read the claim, customer history, policy and policy wording."""
    with backend() as client:
        response = client.get(f"/api/claims/{claim_id}")
    return response_text(response)


@tool
def record_activity(claim_id: str, message: str) -> str:
    """Record a short step in the claim activity feed."""
    with backend() as client:
        response = client.post(
            f"/api/claims/{claim_id}/activity", json={"message": message}
        )
    return response_text(response)


@tool
def record_decision(
    claim_id: str,
    action: str,
    payout: float,
    reason: str,
    policy_section: str,
) -> str:
    """Record an approve, decline or refer decision."""
    with backend() as client:
        response = client.post(
            f"/api/claims/{claim_id}/decision",
            json={
                "action": action,
                "payout": payout,
                "reason": reason,
                "policy_section": policy_section,
            },
        )
    return response_text(response)


@tool
def request_payment(claim_id: str, amount: float) -> str:
    """Request a simulated payment for an approved amount."""
    with backend() as client:
        response = client.post(f"/api/claims/{claim_id}/pay", json={"amount": amount})
    if response.status_code == HTTPStatus.CONFLICT:
        return json.dumps({"status": "blocked", "detail": response.json()["detail"]})
    return response_text(response)


TOOLS: list[BaseTool] = [
    start_work,
    read_claim,
    record_activity,
    record_decision,
    request_payment,
]


def instructions() -> str:
    """Read the agent instructions through the backend API."""
    with backend() as client:
        response = client.get("/api/instructions")
    response.raise_for_status()
    return response.json()["instructions"]


def model() -> ChatOpenAI:
    """Return the configured OpenRouter chat model."""
    name = os.getenv("MODEL_NAME")
    return ChatOpenAI(
        model=name or DEFAULT_MODEL,
        base_url=OPENROUTER_BASE_URL,
        api_key=SecretStr(os.environ["OPENROUTER_API_KEY"]),
        reasoning_effort=None if name else "low",
    )


def run(claim_id: str, thread_id: str, llm: BaseChatModel | None = None) -> str:
    """Run the agent on one claim and return its final reply."""
    agent = create_agent(llm or model(), tools=TOOLS, system_prompt=instructions())
    result = agent.invoke(
        {"messages": [{"role": "user", "content": f"Work claim {claim_id}."}]},
        config={"configurable": {"thread_id": thread_id}},
    )
    return result["messages"][-1].text


def run_queue() -> list[str]:
    """Work each waiting claim in queue order."""
    with backend() as client:
        response = client.get("/api/claims")
    response.raise_for_status()
    claims = response.json()
    return [
        run(claim["claim_id"], str(uuid4()))
        for claim in claims
        if claim["status"] == "waiting"
    ]
