import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="atlas-container" style={{ maxWidth: 600 }}>
      <p className="label">404</p>
      <h1 style={{ font: 'var(--atlas-h2)', marginTop: 0 }}>Page not found</h1>
      <p>
        This page does not exist. It may have been removed or the URL might be incorrect.
      </p>
      <Link
        href="/"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          marginTop: 16,
          minHeight: 'var(--atlas-tap)',
          padding: '0 var(--atlas-space-4)',
          border: 'var(--atlas-border)',
          background: 'var(--atlas-paper)',
          color: 'var(--atlas-ink)',
          font: 'var(--atlas-small)',
          fontWeight: 600,
          textDecoration: 'none',
        }}
      >
        ← Back to Automation section
      </Link>
    </section>
  );
}
