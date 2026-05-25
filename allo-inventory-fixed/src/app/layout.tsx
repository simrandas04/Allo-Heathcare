import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Allo Inventory",
  description: "Multi-warehouse inventory and reservation platform",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <header style={{
            borderBottom: '1px solid var(--border)',
            padding: '16px 32px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            background: 'rgba(10,10,15,0.8)',
            backdropFilter: 'blur(12px)',
            position: 'sticky',
            top: 0,
            zIndex: 50,
          }}>
            <div style={{
              width: 32, height: 32,
              background: 'var(--accent)',
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              fontWeight: 700,
              color: 'white',
              fontFamily: 'DM Serif Display, serif',
            }}>A</div>
            <span style={{ fontFamily: 'DM Serif Display, serif', fontSize: 18, letterSpacing: '-0.02em' }}>
              Allo <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Inventory</span>
            </span>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              <span className="badge badge-pending" style={{ fontSize: 11 }}>Beta</span>
            </div>
          </header>
          <main style={{ padding: '32px', maxWidth: 1200, margin: '0 auto' }}>
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
