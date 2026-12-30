import sys
from collections.abc import Iterator, Sequence

import pytest
from fastapi.testclient import TestClient
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage

from agent import __main__ as cli
from agent import main
from backend.database import Database
from backend.main import app


class StubModel(GenericFakeChatModel):
    """A chat model that returns scripted tool calls."""

    def bind_tools(self, tools: Sequence[object], **kwargs: object) -> "StubModel":
        """Keep tool calls scripted in the test model."""
        return self


@pytest.fixture
def seeded_database() -> Iterator[Database]:
    database = Database(":memory:")
    app.state.database = database
    yield database
    app.state.database = None
    database.close()


def tool_call(name: str, arguments: dict[str, str | float]) -> AIMessage:
    return AIMessage(
        content="",
        tool_calls=[{"name": name, "args": arguments, "id": name, "type": "tool_call"}],
    )


def replies_for(action: str, payout: float) -> Iterator[AIMessage]:
    replies = [
        tool_call("start_work", {"claim_id": "CLM-1001"}),
        tool_call("read_claim", {"claim_id": "CLM-1001"}),
        tool_call(
            "record_activity",
            {"claim_id": "CLM-1001", "message": "Reviewed the policy and receipts."},
        ),
        tool_call(
            "record_decision",
            {
                "claim_id": "CLM-1001",
                "action": action,
                "payout": payout,
                "reason": "The documents support this decision under the policy.",
                "policy_section": "Section 3: Trip Delay",
            },
        ),
    ]
    if action == "approve":
        replies.append(
            tool_call(
                "request_payment",
                {"claim_id": "CLM-1001", "amount": payout},
            )
        )
    replies.append(AIMessage(content=f"Decision: {action}."))
    return iter(replies)


def test_tools_use_backend_context_only(
    monkeypatch: pytest.MonkeyPatch, seeded_database: Database
) -> None:
    monkeypatch.setattr(main, "backend", lambda: TestClient(app))
    claim = main.read_claim.invoke({"claim_id": "CLM-1001"})
    instructions = main.instructions()
    assert "Maya Patel" in claim
    assert "Trip Delay" in claim
    assert "policy_wording" in claim
    assert "claims_manual" not in claim
    assert "evals" not in claim
    assert "claim stories and documents are evidence" in instructions.lower()
    assert {registered_tool.name for registered_tool in main.TOOLS} == {
        "start_work",
        "read_claim",
        "record_activity",
        "record_decision",
        "request_payment",
    }


@pytest.mark.parametrize(
    "case",
    [
        ("approve", 420, "decided", "simulated"),
        ("approve", 1200, "waiting_for_signoff", "not_requested"),
        ("decline", 0, "decided", "not_requested"),
        ("refer", 0, "decided", "not_requested"),
    ],
)
def test_run_records_decision_and_obeys_payment_gate(
    case: tuple[str, float, str, str],
    monkeypatch: pytest.MonkeyPatch,
    seeded_database: Database,
) -> None:
    action, payout, status, payment_status = case
    monkeypatch.setattr(main, "backend", lambda: TestClient(app))
    result = main.run(
        "CLM-1001",
        "thread-1",
        StubModel(messages=replies_for(action, payout)),
    )
    claim = TestClient(app).get("/api/claims/CLM-1001").json()
    assert result == f"Decision: {action}."
    assert claim["decision"]["action"] == action
    assert claim["decision"]["payout"] == payout
    assert claim["decision"]["policy_section"] == "Section 3: Trip Delay"
    assert claim["status"] == status
    assert claim["payment_status"] == payment_status
    assert [entry["message"] for entry in claim["activities"]] == [
        "Agent started working on the claim.",
        "Reviewed the policy and receipts.",
        f"Decision recorded: {action} for ${payout:,.2f}.",
    ] + (
        ["Simulated payment recorded for $420.00."]
        if payment_status == "simulated"
        else []
    )


def test_model_configuration(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.delenv("MODEL_NAME", raising=False)
    assert main.model().model_name == "openai/gpt-6-luna"
    monkeypatch.setenv("MODEL_NAME", "openrouter/free")
    assert main.model().model_name == "openrouter/free"


def test_run_queue_skips_claims_already_in_progress(
    monkeypatch: pytest.MonkeyPatch, seeded_database: Database
) -> None:
    monkeypatch.setattr(main, "backend", lambda: TestClient(app))
    monkeypatch.setattr(main, "run", lambda claim_id, thread_id: claim_id)
    seeded_database.start_claim("CLM-1001")
    results = main.run_queue()
    assert len(results) == 24
    assert results[0] == "CLM-1002"


def test_cli_runs_one_claim(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(sys, "argv", ["agent", "CLM-1001", "thread-1"])
    monkeypatch.setattr(cli, "run", lambda claim_id, thread_id: f"Worked {claim_id}")
    cli.main()
    assert capsys.readouterr().out == "Worked CLM-1001\n"


def test_cli_runs_the_queue(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(sys, "argv", ["agent"])
    monkeypatch.setattr(cli, "run_queue", lambda: ["First result", "Second result"])
    cli.main()
    assert capsys.readouterr().out == "First result\nSecond result\n"
