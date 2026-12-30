export function InstructionsPage({
  instructions,
}: Readonly<{ instructions: string | null }>) {
  return (
    <main className="instructions-page">
      <p className="eyebrow">Reference</p>
      <h1>Agent instructions</h1>
      <p className="page-intro">
        The instructions used when the agent reviews a claim.
      </p>
      {instructions === null ? (
        <p aria-live="polite" className="loading-state" role="status">
          Loading instructions…
        </p>
      ) : (
        <pre
          aria-label="Read-only agent instructions"
          className="instructions-panel"
        >
          {instructions}
        </pre>
      )}
    </main>
  );
}
