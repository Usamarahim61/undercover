import type {
  ClaimActivity,
  ClaimDecision,
  ClaimDetail,
  ClaimDocument,
  ClaimItem,
  ClaimStatus,
  ClaimSummary,
  DecisionAction,
  Handler,
  PreviousClaim,
} from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string") throw new Error(`Invalid ${key} from backend`);
  return value;
}

function numberField(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Invalid ${key} from backend`);
  }
  return value;
}

function booleanField(record: Record<string, unknown>, key: string): boolean {
  const value = record[key];
  if (typeof value !== "boolean")
    throw new Error(`Invalid ${key} from backend`);
  return value;
}

function recordField(
  record: Record<string, unknown>,
  key: string,
): Record<string, unknown> {
  const value = record[key];
  if (!isRecord(value)) throw new Error(`Invalid ${key} from backend`);
  return value;
}

function arrayField(record: Record<string, unknown>, key: string): unknown[] {
  const value = record[key];
  if (!Array.isArray(value)) throw new Error(`Invalid ${key} from backend`);
  return value;
}

function statusField(record: Record<string, unknown>): ClaimStatus {
  const value = stringField(record, "status");
  if (!isClaimStatus(value)) {
    throw new Error("Invalid claim status from backend");
  }
  return value;
}

function isClaimStatus(value: string): value is ClaimStatus {
  return (
    value === "waiting" ||
    value === "in_progress" ||
    value === "waiting_for_signoff" ||
    value === "decided"
  );
}

function isDecisionAction(value: string): value is DecisionAction {
  return value === "approve" || value === "decline" || value === "refer";
}

function parseSummary(value: unknown): ClaimSummary {
  if (!isRecord(value)) throw new Error("Invalid claim from backend");
  return {
    claim_id: stringField(value, "claim_id"),
    customer_name: stringField(value, "customer_name"),
    claim_type: stringField(value, "claim_type"),
    submitted_on: stringField(value, "submitted_on"),
    summary: stringField(value, "summary"),
    amount_claimed: numberField(value, "amount_claimed"),
    status: statusField(value),
    run_requested: booleanField(value, "run_requested"),
  };
}

function parseDecision(value: unknown): ClaimDecision | null {
  if (value === null) return null;
  if (!isRecord(value)) throw new Error("Invalid claim decision from backend");
  const action = stringField(value, "action");
  if (!isDecisionAction(action)) {
    throw new Error("Invalid decision action from backend");
  }
  return {
    action,
    payout: numberField(value, "payout"),
    reason: stringField(value, "reason"),
    policy_section: stringField(value, "policy_section"),
  };
}

function parseItem(value: unknown): ClaimItem {
  if (!isRecord(value)) throw new Error("Invalid claim item from backend");
  return {
    description: stringField(value, "description"),
    category: stringField(value, "category"),
    amount: numberField(value, "amount"),
  };
}

function parseDocument(value: unknown): ClaimDocument {
  if (!isRecord(value))
    throw new Error("Invalid supporting document from backend");
  return {
    name: stringField(value, "name"),
    type: stringField(value, "type"),
    content: stringField(value, "content"),
  };
}

function parsePreviousClaim(value: unknown): PreviousClaim {
  if (!isRecord(value)) throw new Error("Invalid claim history from backend");
  return {
    claim_id: stringField(value, "claim_id"),
    filed_on: stringField(value, "filed_on"),
    summary: stringField(value, "summary"),
    outcome: stringField(value, "outcome"),
    amount_paid: numberField(value, "amount_paid"),
  };
}

function parseActivity(value: unknown): ClaimActivity {
  if (!isRecord(value)) throw new Error("Invalid activity from backend");
  return {
    message: stringField(value, "message"),
    created_at: stringField(value, "created_at"),
  };
}

function parseClaimDetail(value: unknown): ClaimDetail {
  if (!isRecord(value)) throw new Error("Invalid claim detail from backend");
  const customer = recordField(value, "customer");
  const policy = recordField(value, "policy");
  const trip = recordField(policy, "trip");
  const plan = recordField(value, "plan");
  const signedOff = value.signed_off_by;
  const paymentAmount = value.payment_amount;
  const paymentStatus = stringField(value, "payment_status");
  if (paymentStatus !== "not_requested" && paymentStatus !== "simulated") {
    throw new Error("Invalid payment status from backend");
  }
  if (signedOff !== null && typeof signedOff !== "string") {
    throw new Error("Invalid sign-off handler from backend");
  }
  if (paymentAmount !== null && typeof paymentAmount !== "number") {
    throw new Error("Invalid payment amount from backend");
  }
  return {
    claim_id: stringField(value, "claim_id"),
    customer_id: stringField(value, "customer_id"),
    claim_type: stringField(value, "claim_type"),
    submitted_on: stringField(value, "submitted_on"),
    incident_date: stringField(value, "incident_date"),
    incident_location: stringField(value, "incident_location"),
    summary: stringField(value, "summary"),
    story: stringField(value, "story"),
    amount_claimed: numberField(value, "amount_claimed"),
    items: arrayField(value, "items").map(parseItem),
    documents: arrayField(value, "documents").map(parseDocument),
    status: statusField(value),
    run_requested: booleanField(value, "run_requested"),
    customer: {
      name: stringField(customer, "name"),
      previous_claims: arrayField(customer, "previous_claims").map(
        parsePreviousClaim,
      ),
    },
    policy: {
      policy_id: stringField(policy, "policy_id"),
      plan: stringField(policy, "plan"),
      purchased_on: stringField(policy, "purchased_on"),
      travelers: arrayField(policy, "travelers").map((traveler) => {
        if (typeof traveler !== "string")
          throw new Error("Invalid traveler from backend");
        return traveler;
      }),
      add_ons: arrayField(policy, "add_ons").map((addOn) => {
        if (typeof addOn !== "string")
          throw new Error("Invalid add-on from backend");
        return addOn;
      }),
      trip: {
        destination: stringField(trip, "destination"),
        departs_on: stringField(trip, "departs_on"),
        returns_on: stringField(trip, "returns_on"),
        trip_cost: numberField(trip, "trip_cost"),
      },
    },
    plan: { name: stringField(plan, "name") },
    policy_wording: stringField(value, "policy_wording"),
    decision: parseDecision(value.decision),
    signed_off_by: signedOff,
    payment_status: paymentStatus,
    payment_amount: paymentAmount,
    activities: arrayField(value, "activities").map(parseActivity),
  };
}

async function request(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, init);
  const body: unknown = await response.json();
  if (!response.ok) {
    const detail =
      isRecord(body) && typeof body.detail === "string"
        ? body.detail
        : "Request failed";
    throw new Error(detail);
  }
  return body;
}

export async function fetchClaims(): Promise<ClaimSummary[]> {
  const value = await request("/api/claims");
  if (!Array.isArray(value))
    throw new Error("Invalid claims response from backend");
  return value.map(parseSummary);
}

export async function fetchClaim(claimId: string): Promise<ClaimDetail> {
  return parseClaimDetail(
    await request(`/api/claims/${encodeURIComponent(claimId)}`),
  );
}

export async function fetchHandlers(): Promise<Handler[]> {
  const value = await request("/api/handlers");
  if (!Array.isArray(value))
    throw new Error("Invalid handlers response from backend");
  return value.map((handler) => {
    if (
      !isRecord(handler) ||
      typeof handler.can_approve_over_limit !== "boolean"
    ) {
      throw new Error("Invalid handler from backend");
    }
    return {
      handler_id: stringField(handler, "handler_id"),
      name: stringField(handler, "name"),
      can_approve_over_limit: handler.can_approve_over_limit,
    };
  });
}

export async function fetchInstructions(): Promise<string> {
  const value = await request("/api/instructions");
  if (!isRecord(value))
    throw new Error("Invalid instructions response from backend");
  return stringField(value, "instructions");
}

export async function signOffClaim(
  claimId: string,
  handlerId: string,
): Promise<void> {
  await request(`/api/claims/${encodeURIComponent(claimId)}/sign-off`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ handler_id: handlerId }),
  });
}

export async function payClaim(claimId: string, amount: number): Promise<void> {
  await request(`/api/claims/${encodeURIComponent(claimId)}/pay`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });
}

export async function runAgent(claimId: string): Promise<void> {
  await request(`/api/claims/${encodeURIComponent(claimId)}/run`, {
    method: "POST",
  });
}
