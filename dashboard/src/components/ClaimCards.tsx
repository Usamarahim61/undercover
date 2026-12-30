import { date, money } from "../format";
import type { ClaimDetail, Handler } from "../types";
import { ActivityList } from "./ActivityList";

export function RunAgentCard({
  claim,
  saving,
  onRun,
}: Readonly<{
  claim: ClaimDetail;
  saving: boolean;
  onRun: () => void;
}>) {
  if (claim.status !== "waiting") return null;
  let buttonLabel = "Run agent";
  if (saving) buttonLabel = "Starting agent…";
  else if (claim.run_requested) buttonLabel = "Agent queued";
  return (
    <section aria-label="Agent run" className="run-card">
      <div>
        <p className="eyebrow">Claims review</p>
        <h3>
          {claim.run_requested ? "Agent queued" : "Ready for agent review"}
        </h3>
        <p aria-live="polite">
          {claim.run_requested
            ? "The agent will update this claim as it works."
            : "Start the agent to review the claim against its policy."}
        </p>
      </div>
      <button
        className="primary-button"
        disabled={saving || claim.run_requested}
        onClick={onRun}
        type="button"
      >
        {buttonLabel}
      </button>
    </section>
  );
}

export function SignOffCard({
  claim,
  handlers,
  saving,
  onSignOff,
}: Readonly<{
  claim: ClaimDetail;
  handlers: Handler[];
  saving: boolean;
  onSignOff: (handlerId: string) => void;
}>) {
  const handler = handlers.find((item) => item.can_approve_over_limit);
  if (!claim.decision || claim.status !== "waiting_for_signoff") return null;
  return (
    <section aria-labelledby="signoff-title" className="signoff-card">
      <div>
        <p className="eyebrow">Handler review</p>
        <h3 id="signoff-title">Sign-off required</h3>
        <p>
          The {money(claim.decision.payout)} payout is over the $1,000 limit.
          Payment stays blocked until a handler signs off.
        </p>
      </div>
      <div className="signoff-controls">
        {handler ? (
          <>
            <p className="signing-handler">Signing off as {handler.name}</p>
            <button
              className="primary-button"
              disabled={saving}
              onClick={() => {
                onSignOff(handler.handler_id);
              }}
              type="button"
            >
              {saving ? "Recording sign-off…" : "Sign off and record payment"}
            </button>
          </>
        ) : (
          <p className="empty-copy">No handler can sign off this payout.</p>
        )}
      </div>
    </section>
  );
}

export function OverviewCard({ claim }: Readonly<{ claim: ClaimDetail }>) {
  return (
    <section className="detail-card story-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Customer statement</p>
          <h3>What happened</h3>
        </div>
        <span className="detail-date">
          Submitted {date(claim.submitted_on)}
        </span>
      </div>
      <p className="story-text">{claim.story}</p>
      <dl className="fact-grid">
        <div>
          <dt>Incident date</dt>
          <dd>{date(claim.incident_date)}</dd>
        </div>
        <div>
          <dt>Location</dt>
          <dd>{claim.incident_location}</dd>
        </div>
        <div>
          <dt>Claimed</dt>
          <dd>{money(claim.amount_claimed)}</dd>
        </div>
      </dl>
    </section>
  );
}

export function PolicyCard({ claim }: Readonly<{ claim: ClaimDetail }>) {
  return (
    <section className="detail-card">
      <p className="eyebrow">Policy context</p>
      <h3>{claim.plan.name}</h3>
      <dl className="fact-grid policy-facts">
        <div>
          <dt>Policy</dt>
          <dd>{claim.policy.policy_id}</dd>
        </div>
        <div>
          <dt>Destination</dt>
          <dd>{claim.policy.trip.destination}</dd>
        </div>
        <div>
          <dt>Covered dates</dt>
          <dd>
            {date(claim.policy.trip.departs_on)} –{" "}
            {date(claim.policy.trip.returns_on)}
          </dd>
        </div>
        <div>
          <dt>Travelers</dt>
          <dd>{claim.policy.travelers.join(", ")}</dd>
        </div>
        <div>
          <dt>Add-ons</dt>
          <dd>
            {claim.policy.add_ons.length
              ? claim.policy.add_ons.join(", ")
              : "None"}
          </dd>
        </div>
      </dl>
      <details className="wording-details">
        <summary>Read policy wording</summary>
        <pre>{claim.policy_wording}</pre>
      </details>
    </section>
  );
}

export function ItemsCard({ claim }: Readonly<{ claim: ClaimDetail }>) {
  return (
    <section className="detail-card">
      <p className="eyebrow">Claimed expenses</p>
      <h3>Items</h3>
      <ul className="item-list">
        {claim.items.map((item) => (
          <li key={`${item.category}-${item.description}`}>
            <div>
              <strong>{item.description}</strong>
              <span>{item.category.replaceAll("_", " ")}</span>
            </div>
            <strong>{money(item.amount)}</strong>
          </li>
        ))}
      </ul>
      <p className="total-row">
        <span>Total claimed</span>
        <strong>{money(claim.amount_claimed)}</strong>
      </p>
    </section>
  );
}

export function CustomerHistoryCard({
  claim,
}: Readonly<{ claim: ClaimDetail }>) {
  return (
    <section className="detail-card">
      <p className="eyebrow">Customer record</p>
      <h3>{claim.customer.name}</h3>
      {claim.customer.previous_claims.length ? (
        <ul className="history-list">
          {claim.customer.previous_claims.map((previous) => (
            <li key={previous.claim_id}>
              <div>
                <strong>{previous.claim_id}</strong>
                <span>{previous.summary}</span>
              </div>
              <div className="history-outcome">
                <span>{previous.outcome}</span>
                <strong>{money(previous.amount_paid)}</strong>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty-copy">No previous claims.</p>
      )}
    </section>
  );
}

export function DocumentsCard({ claim }: Readonly<{ claim: ClaimDetail }>) {
  return (
    <section className="detail-card">
      <p className="eyebrow">Supporting evidence</p>
      <h3>Documents</h3>
      <div className="document-list">
        {claim.documents.map((document) => (
          <details key={`${document.name}-${document.type}`}>
            <summary>
              <span>{document.name}</span>
              <span className="document-type">
                {document.type.replaceAll("_", " ")}
              </span>
            </summary>
            <p>{document.content}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function ActivityCard({ claim }: Readonly<{ claim: ClaimDetail }>) {
  return (
    <section className="detail-card">
      <p className="eyebrow">Agent progress</p>
      <h3>Activity</h3>
      <ActivityList activities={claim.activities} />
    </section>
  );
}

export function DecisionCard({ claim }: Readonly<{ claim: ClaimDetail }>) {
  if (!claim.decision) return null;
  return (
    <section
      aria-labelledby="decision-title"
      className="detail-card decision-card"
    >
      <p className="eyebrow">Agent decision</p>
      <div className="section-heading">
        <h3 id="decision-title">{claim.decision.action}</h3>
        {claim.decision.action === "approve" && (
          <strong className="decision-amount">
            {money(claim.decision.payout)}
          </strong>
        )}
      </div>
      <p>{claim.decision.reason}</p>
      <p className="policy-citation">{claim.decision.policy_section}</p>
      {claim.payment_status === "simulated" && (
        <p className="payment-note">
          Simulated payment recorded: {money(claim.payment_amount ?? 0)}
        </p>
      )}
      {claim.signed_off_by && (
        <p className="payment-note">Signed off by {claim.signed_off_by}.</p>
      )}
    </section>
  );
}
