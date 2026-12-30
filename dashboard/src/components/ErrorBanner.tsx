export function ErrorBanner({
  message,
  onDismiss,
}: Readonly<{ message: string; onDismiss: () => void }>) {
  return (
    <div className="error-banner" role="alert">
      <span>{message}</span>
      <button
        aria-label="Dismiss error"
        onClick={() => {
          onDismiss();
        }}
        type="button"
      >
        Dismiss
      </button>
    </div>
  );
}
