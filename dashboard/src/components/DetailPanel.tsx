import type { ClaimDetail, ClaimSummary, Handler } from "../types";
import { ClaimView } from "./ClaimView";

interface DetailPanelProps {
  claim: ClaimDetail | null;
  selectedSummary: ClaimSummary | null;
  handlers: Handler[];
  saving: boolean;
  onRun: () => void;
  onSignOff: (handlerId: string) => void;
}

export function DetailPanel({
  claim,
  selectedSummary,
  handlers,
  saving,
  onRun,
  onSignOff,
}: Readonly<DetailPanelProps>) {
  if (claim) {
    return (
      <section aria-label="Claim details" className="detail-panel">
        <ClaimView
          claim={claim}
          handlers={handlers}
          onRun={onRun}
          onSignOff={onSignOff}
          saving={saving}
        />
      </section>
    );
  }
  if (selectedSummary) {
    return (
      <section aria-label="Claim details" className="detail-panel">
        <p aria-live="polite" className="loading-state" role="status">
          Loading {selectedSummary.claim_id}…
        </p>
      </section>
    );
  }
  return (
    <section aria-label="Claim details" className="detail-panel">
      <div className="empty-detail">
        <span aria-hidden="true" className="empty-mark">
          UC
        </span>
        <h2>Select a claim</h2>
        <p>Choose a claim from the queue to review its details.</p>
      </div>
    </section>
  );
}
