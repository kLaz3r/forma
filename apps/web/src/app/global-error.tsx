"use client";

/**
 * Last-resort error boundary: replaces the root layout, so it has to render
 * its own document and cannot rely on the app's global stylesheet.
 */
export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          background: "#f6f6f4",
          color: "#18181b",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <main
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <div style={{ maxWidth: 420, textAlign: "center" }}>
            <h1 style={{ margin: 0, fontSize: 20 }}>Forma hit an unexpected error</h1>
            <p style={{ margin: "10px 0 20px", fontSize: 14, lineHeight: 1.5, color: "#52525b" }}>
              Please try again. If the problem continues, reload the page.
            </p>
            <button
              type="button"
              onClick={() => retry()}
              style={{
                border: "none",
                borderRadius: 8,
                padding: "9px 16px",
                background: "#18181b",
                color: "#ffffff",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
