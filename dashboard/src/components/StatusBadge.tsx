import { statusClass, statusLabels } from "../format";
import type { ClaimStatus } from "../types";

export function StatusBadge({ status }: Readonly<{ status: ClaimStatus }>) {
  return <span className={statusClass(status)}>{statusLabels[status]}</span>;
}
