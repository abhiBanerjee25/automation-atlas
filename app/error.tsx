'use client';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="atlas-container" style={{ maxWidth: 600 }}>
      <p className="label">Error</p>
      <h1 style={{ font: 'var(--atlas-h2)', marginTop: 0 }}>Something went wrong</h1>
      <p>An unexpected error occurred. Please try again or contact us if the problem persists.</p>
      {error.digest && (
        <p style={{ font: 'var(--atlas-small)', color: 'var(--atlas-muted)' }}>
          Reference: {error.digest}
        </p>
      )}
      <button
        onClick={reset}
        style={{
          marginTop: 16,
          padding: '10px 18px',
          background: 'var(--atlas-ink)',
          color: 'var(--atlas-paper)',
          border: 'none',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Try Again
      </button>
    </section>
  );
}
