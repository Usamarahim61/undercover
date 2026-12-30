export type ClaimStatus =
  "waiting" | "in_progress" | "waiting_for_signoff" | "decided";

export type DecisionAction = "approve" | "decline" | "refer";

export interface ClaimSummary {
  claim_id: string;
  customer_name: string;
  claim_type: string;
  submitted_on: string;
  summary: string;
  amount_claimed: number;
  status: ClaimStatus;
  run_requested: boolean;
}

export interface ClaimDecision {
  action: DecisionAction;
  payout: number;
  reason: string;
  policy_section: string;
}

export interface ClaimItem {
  description: string;
  category: string;
  amount: number;
}

export interface ClaimDocument {
  name: string;
  type: string;
  content: string;
}

export interface PreviousClaim {
  claim_id: string;
  filed_on: string;
  summary: string;
  outcome: string;
  amount_paid: number;
}

export interface ClaimActivity {
  message: string;
  created_at: string;
}

export interface ClaimDetail {
  claim_id: string;
  customer_id: string;
  claim_type: string;
  submitted_on: string;
  incident_date: string;
  incident_location: string;
  summary: string;
  story: string;
  amount_claimed: number;
  items: ClaimItem[];
  documents: ClaimDocument[];
  status: ClaimStatus;
  run_requested: boolean;
  customer: {
    name: string;
    previous_claims: PreviousClaim[];
  };
  policy: {
    policy_id: string;
    plan: string;
    purchased_on: string;
    travelers: string[];
    add_ons: string[];
    trip: {
      destination: string;
      departs_on: string;
      returns_on: string;
      trip_cost: number;
    };
  };
  plan: {
    name: string;
  };
  policy_wording: string;
  decision: ClaimDecision | null;
  signed_off_by: string | null;
  payment_status: "not_requested" | "simulated";
  payment_amount: number | null;
  activities: ClaimActivity[];
}

export interface Handler {
  handler_id: string;
  name: string;
  can_approve_over_limit: boolean;
}
