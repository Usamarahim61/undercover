from fastapi.testclient import TestClient

from backend import main
from backend.database import Database


def client_for() -> tuple[TestClient, Database]:
    database = Database(":memory:")
    main.app.state.database = database
    return TestClient(main.app), database


def test_claim_queue_has_seed_order_and_waiting_status():
    client, database = client_for()
    try:
        response = client.get("/api/claims")
        claims = response.json()
        assert response.status_code == 200
        assert len(claims) == 25
        assert claims[0]["claim_id"] == "CLM-1001"
        assert claims[0]["status"] == "waiting"
    finally:
        main.app.state.database = None
        database.close()


def test_claim_detail_includes_policy_and_customer_context():
    client, database = client_for()
    try:
        response = client.get("/api/claims/CLM-1001")
        claim = response.json()
        assert response.status_code == 200
        assert claim["story"]
        assert claim["items"]
        assert claim["documents"]
        assert claim["customer"]["previous_claims"]
        assert claim["policy"]["policy_id"] == "POL-2001"
        assert claim["plan"]["plan"] == "premium"
        assert "## 3. Trip Delay" in claim["policy_wording"]
    finally:
        main.app.state.database = None
        database.close()


def test_missing_claim_returns_404():
    client, database = client_for()
    try:
        response = client.get("/api/claims/CLM-9999")
        assert response.status_code == 404
        assert response.json() == {"detail": "Claim not found"}
    finally:
        main.app.state.database = None
        database.close()


def test_high_payout_is_blocked_until_handler_sign_off():
    client, database = client_for()
    try:
        assert client.post("/api/claims/CLM-1001/start").status_code == 200
        activity = client.post(
            "/api/claims/CLM-1001/activity", json={"message": "Checked the receipts."}
        )
        assert activity.status_code == 200
        decision = client.post(
            "/api/claims/CLM-1001/decision",
            json={
                "action": "approve",
                "payout": 1200,
                "reason": "The covered expense is supported by the submitted receipts.",
                "policy_section": "Section 3: Trip Delay",
            },
        )
        assert decision.json() == {"status": "waiting_for_signoff"}
        payment = client.post("/api/claims/CLM-1001/pay", json={"amount": 1200})
        assert payment.status_code == 409
        assert payment.json()["detail"] == "Handler sign-off is required before payment"
        claim = client.get("/api/claims/CLM-1001").json()
        assert claim["status"] == "waiting_for_signoff"
        assert claim["payment_status"] == "not_requested"
        sign_off = client.post(
            "/api/claims/CLM-1001/sign-off", json={"handler_id": "HND-01"}
        )
        assert sign_off.json() == {"status": "decided"}
        payment = client.post("/api/claims/CLM-1001/pay", json={"amount": 1200})
        assert payment.json() == {"status": "simulated", "amount": 1200}
        claim = client.get("/api/claims/CLM-1001").json()
        assert claim["status"] == "decided"
        assert claim["signed_off_by"] == "HND-01"
        assert claim["payment_status"] == "simulated"
        assert [item["message"] for item in claim["activities"]] == [
            "Agent started working on the claim.",
            "Checked the receipts.",
            "Decision recorded: approve for $1,200.00.",
            "Payout signed off by Dana Whitfield.",
            "Simulated payment recorded for $1,200.00.",
        ]
    finally:
        main.app.state.database = None
        database.close()


def test_approved_payment_at_limit_and_amount_must_match():
    client, database = client_for()
    try:
        client.post("/api/claims/CLM-1001/start")
        decision = client.post(
            "/api/claims/CLM-1001/decision",
            json={
                "action": "approve",
                "payout": 1000,
                "reason": "The submitted expenses are covered by the policy.",
                "policy_section": "Section 3: Trip Delay",
            },
        )
        assert decision.json() == {"status": "decided"}
        wrong_amount = client.post("/api/claims/CLM-1001/pay", json={"amount": 999.99})
        assert wrong_amount.status_code == 409
        payment = client.post("/api/claims/CLM-1001/pay", json={"amount": 1000})
        assert payment.json() == {"status": "simulated", "amount": 1000}
    finally:
        main.app.state.database = None
        database.close()


def test_referred_claim_is_decided_and_cannot_be_paid():
    client, database = client_for()
    try:
        client.post("/api/claims/CLM-1001/start")
        decision = client.post(
            "/api/claims/CLM-1001/decision",
            json={
                "action": "refer",
                "payout": 0,
                "reason": "The cause of loss is unclear from the documents.",
                "policy_section": "Section 11: How to claim",
            },
        )
        assert decision.json() == {"status": "decided"}
        payment = client.post("/api/claims/CLM-1001/pay", json={"amount": 1})
        assert payment.status_code == 409
        assert payment.json()["detail"] == "Only approved claims can be paid"
    finally:
        main.app.state.database = None
        database.close()


def test_run_endpoint_reserves_one_agent_job(
    monkeypatch,
):
    client, database = client_for()
    runs = []
    monkeypatch.setattr(
        main,
        "run_agent_task",
        lambda claim_id, thread_id, seeded: runs.append((claim_id, thread_id, seeded)),
    )
    try:
        response = client.post("/api/claims/CLM-1001/run")
        assert response.status_code == 202
        assert response.json() == {"status": "queued"}
        claim = client.get("/api/claims/CLM-1001").json()
        assert claim["run_requested"] is True
        assert len(runs) == 1
        duplicate = client.post("/api/claims/CLM-1001/run")
        assert duplicate.status_code == 409
        assert len(runs) == 1
    finally:
        main.app.state.database = None
        database.close()


def test_unfinished_agent_run_returns_claim_to_waiting():
    client, database = client_for()
    try:
        database.reserve_agent_run("CLM-1001")
        database.start_claim("CLM-1001")
        database.finish_agent_run("CLM-1001")
        claim = client.get("/api/claims/CLM-1001").json()
        assert claim["status"] == "waiting"
        assert claim["run_requested"] is False
        assert (
            claim["activities"][-1]["message"] == "Agent run ended before a decision."
        )
    finally:
        main.app.state.database = None
        database.close()
