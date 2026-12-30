import type { ClaimDetail, Handler } from "../types";
import { StatusBadge } from "./StatusBadge";
import {
  ActivityCard,
  CustomerHistoryCard,
  DecisionCard,
  DocumentsCard,
  ItemsCard,
  OverviewCard,
  PolicyCard,
  SignOffCard,
} from "./ClaimCards";

interface ClaimViewProps {
  claim: ClaimDetail;
  handlers: Handler[];
  saving: boolean;
  onSignOff: (handlerId: string) => void;
}

export function ClaimView({
  claim,
  handlers,
  saving,
  onSignOff,
}: Readonly<ClaimViewProps>) {
  return (
    <article aria-labelledby="claim-title" className="claim-view">
      <div className="claim-heading">
        <div>
          <p className="eyebrow">Claim {claim.claim_id}</p>
          <h2 id="claim-title">{claim.customer.name}</h2>
          <p className="claim-subtitle">{claim.summary}</p>
        </div>
        <StatusBadge status={claim.status} />
      </div>
      <SignOffCard
        claim={claim}
        handlers={handlers}
        onSignOff={onSignOff}
        saving={saving}
      />
      <div className="detail-grid">
        <OverviewCard claim={claim} />
        <PolicyCard claim={claim} />
        <ItemsCard claim={claim} />
        <CustomerHistoryCard claim={claim} />
        <DocumentsCard claim={claim} />
        <ActivityCard claim={claim} />
        <DecisionCard claim={claim} />
      </div>
    </article>
  );
}
