export default function WorkflowDiagram({
  altText,
  steps,
}: {
  altText: string;
  steps?: string[];
}) {
  const safeSteps =
    steps && steps.length > 0
      ? steps.slice(0, 5)
      : ['Question Discovered', 'Grounded Draft', 'Expert Review', 'Published Answer'];

  return (
    <figure
      style={{
        margin: '24px 0',
        border: 'var(--atlas-border)',
        padding: 16,
        background: 'var(--atlas-paper)',
      }}
    >
      <svg
        role="img"
        aria-label={altText}
        viewBox={`0 0 ${16 + safeSteps.length * 195} 110`}
        width="100%"
        style={{ display: 'block', maxWidth: 16 + safeSteps.length * 195, height: 'auto' }}
      >
        <title>{altText}</title>
        {safeSteps.map((label, idx) => {
          const x = 16 + idx * 195;
          return (
            <g key={`${label}-${idx}`}>
              <rect
                x={x}
                y={20}
                width={170}
                height={66}
                fill="#FFFFFF"
                stroke="#0F1B2D"
                strokeWidth="2"
              />
              <text
                x={x + 85}
                y={58}
                textAnchor="middle"
                fill="#0F1B2D"
                fontFamily="IBM Plex Sans, sans-serif"
                fontSize="13"
                fontWeight="600"
              >
                {label.length > 20 ? `${label.slice(0, 19)}…` : label}
              </text>
              {idx < safeSteps.length - 1 && (
                <line
                  x1={x + 170}
                  y1={53}
                  x2={x + 195}
                  y2={53}
                  stroke="#6B4A3A"
                  strokeWidth="2"
                />
              )}
            </g>
          );
        })}
      </svg>
      <figcaption
        style={{
          marginTop: 10,
          font: 'var(--atlas-small)',
          color: 'var(--atlas-muted)',
        }}
      >
        {altText}
      </figcaption>
    </figure>
  );
}