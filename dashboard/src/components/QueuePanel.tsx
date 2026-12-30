import { money } from "../format";
import type { ClaimSummary } from "../types";
import { StatusBadge } from "./StatusBadge";

interface QueuePanelProps {
  claims: ClaimSummary[];
  selectedClaimId: string | null;
  loading: boolean;
  onSelect: (claimId: string) => void;
}

export function QueuePanel({
  claims,
  selectedClaimId,
  loading,
  onSelect,
}: Readonly<QueuePanelProps>) {
  let queueContent = (
    <div className="queue-list">
      {claims.map((claim) => (
        <button
          aria-current={selectedClaimId === claim.claim_id ? "page" : undefined}
          className={`queue-row${selectedClaimId === claim.claim_id ? " queue-row-selected" : ""}`}
          key={claim.claim_id}
          onClick={() => {
            onSelect(claim.claim_id);
          }}
          type="button"
        >
          <span className="queue-row-top">
            <span className="claim-id">{claim.claim_id}</span>
            <StatusBadge status={claim.status} />
          </span>
          <span className="queue-customer">{claim.customer_name}</span>
          <span className="queue-summary">{claim.summary}</span>
          <span className="queue-row-bottom">
            <span>{claim.claim_type.replaceAll("_", " ")}</span>
            <span>{money(claim.amount_claimed)}</span>
          </span>
        </button>
      ))}
    </div>
  );
  if (loading) {
    queueContent = (
      <p aria-live="polite" className="loading-state" role="status">
        Loading claims…
      </p>
    );
  } else if (claims.length === 0) {
    queueContent = <p className="empty-copy">The queue is empty.</p>;
  }
  return (
    <aside aria-label="Claims queue" className="queue-panel">
      <div className="queue-heading">
        <div>
          <p className="eyebrow">Claims desk</p>
          <h1>Claims queue</h1>
        </div>
        <span className="queue-count">{claims.length}</span>
      </div>
      {queueContent}
    </aside>
  );
}
