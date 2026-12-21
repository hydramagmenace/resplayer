export default function HomePage() {
  return (
    <main
      style={{
        maxWidth: 640,
        margin: "80px auto",
        padding: "0 24px",
        lineHeight: 1.6,
      }}
    >
      <div
        style={{
          background: "#FFFFFF",
          border: "1px solid #E6E4DD",
          borderRadius: 16,
          padding: 32,
          boxShadow: "0 4px 16px -4px rgba(24, 24, 27, 0.06)",
        }}
      >
        <p
          style={{
            margin: "0 0 8px",
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "#059669",
          }}
        >
          Service Running
        </p>
        <h1 style={{ margin: "0 0 12px", fontSize: 28, fontWeight: 700 }}>
          RespLayer Cloud API
        </h1>
        <p style={{ margin: "0 0 20px", color: "#52525B" }}>
          REST backend powering RespLayer authentication, saved views, revision
          history, delta sync, and shareable snapshots.
        </p>
        <div style={{ display: "flex", gap: 16, fontSize: 14 }}>
          <a
            href="/api/v1/health"
            style={{ color: "#4F46E5", fontWeight: 600, textDecoration: "none" }}
          >
            Health Check &rarr;
          </a>
          <a
            href="/api/v1/demo/storefront"
            style={{ color: "#4F46E5", fontWeight: 600, textDecoration: "none" }}
          >
            Demo Storefront JSON &rarr;
          </a>
        </div>
      </div>
    </main>
  );
}
