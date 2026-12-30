import { useEffect, useMemo, useState } from "react";
import {
  fetchClaim,
  fetchClaims,
  fetchHandlers,
  fetchInstructions,
  payClaim,
  runAgent,
  signOffClaim,
} from "./api";
import { DetailPanel } from "./components/DetailPanel";
import { ErrorBanner } from "./components/ErrorBanner";
import { InstructionsPage } from "./components/InstructionsPage";
import { QueuePanel } from "./components/QueuePanel";
import { Topbar } from "./components/Topbar";
import type { ClaimDetail, ClaimSummary, Handler } from "./types";
import "./App.css";

export function App() {
  const [claims, setClaims] = useState<ClaimSummary[]>([]);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [claim, setClaim] = useState<ClaimDetail | null>(null);
  const [handlers, setHandlers] = useState<Handler[]>([]);
  const [instructions, setInstructions] = useState<string | null>(null);
  const [page, setPage] = useState<"claims" | "instructions">("claims");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSummary = useMemo(
    () => claims.find((item) => item.claim_id === selectedClaimId) ?? null,
    [claims, selectedClaimId],
  );
  const visibleClaim =
    selectedClaimId !== null && claim?.claim_id === selectedClaimId
      ? claim
      : null;

  useEffect(() => {
    let active = true;
    void Promise.all([fetchClaims(), fetchHandlers()])
      .then(([queue, handlerList]) => {
        if (!active) return;
        setClaims(queue);
        setHandlers(handlerList);
        setSelectedClaimId(queue[0]?.claim_id ?? null);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : "Could not load claims.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedClaimId || page !== "claims") return;
    let active = true;
    const refresh = () => {
      void Promise.all([fetchClaim(selectedClaimId), fetchClaims()])
        .then(([value, queue]) => {
          if (!active) return;
          setClaim(value);
          setClaims(queue);
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(
              reason instanceof Error
                ? reason.message
                : "Could not load claim.",
            );
          }
        });
    };
    refresh();
    const interval = window.setInterval(refresh, 2000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [page, selectedClaimId]);

  useEffect(() => {
    if (page !== "instructions" || instructions !== null) return;
    let active = true;
    void fetchInstructions()
      .then((value) => {
        if (active) setInstructions(value);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not load instructions.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [instructions, page]);

  async function handleSignOff(handlerId: string) {
    if (visibleClaim?.decision?.action !== "approve") return;
    setSaving(true);
    setError(null);
    try {
      await signOffClaim(visibleClaim.claim_id, handlerId);
      await payClaim(visibleClaim.claim_id, visibleClaim.decision.payout);
      const [updated, queue] = await Promise.all([
        fetchClaim(visibleClaim.claim_id),
        fetchClaims(),
      ]);
      setClaim(updated);
      setClaims(queue);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not record sign-off.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleRun() {
    if (visibleClaim?.status !== "waiting") return;
    setSaving(true);
    setError(null);
    try {
      await runAgent(visibleClaim.claim_id);
      const [updated, queue] = await Promise.all([
        fetchClaim(visibleClaim.claim_id),
        fetchClaims(),
      ]);
      setClaim(updated);
      setClaims(queue);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not start the agent.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="app-frame">
      <Topbar page={page} onNavigate={setPage} />
      {error && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
      )}
      {page === "instructions" ? (
        <InstructionsPage instructions={instructions} />
      ) : (
        <main className="workspace" id="claims">
          <QueuePanel
            claims={claims}
            loading={loading}
            onSelect={setSelectedClaimId}
            selectedClaimId={selectedClaimId}
          />
          <DetailPanel
            claim={visibleClaim}
            handlers={handlers}
            onRun={() => {
              void handleRun();
            }}
            onSignOff={(handlerId) => {
              void handleSignOff(handlerId);
            }}
            saving={saving}
            selectedSummary={selectedSummary}
          />
        </main>
      )}
    </div>
  );
}
