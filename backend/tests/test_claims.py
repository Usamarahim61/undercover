from fastapi.testclient import TestClient

from backend import main
from backend.database import Database


def client_for() -> tuple[TestClient, Database]:
    database = Database(":memory:")
    main.app.dependency_overrides[main.get_database] = lambda: database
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
        main.app.dependency_overrides.clear()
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
        main.app.dependency_overrides.clear()
        database.close()


def test_missing_claim_returns_404():
    client, database = client_for()
    try:
        response = client.get("/api/claims/CLM-9999")
        assert response.status_code == 404
        assert response.json() == {"detail": "Claim not found"}
    finally:
        main.app.dependency_overrides.clear()
        database.close()
