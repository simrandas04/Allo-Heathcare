"use client";
async function fetchProducts() {
  const res = await fetch("/api/products");
  const data = await res.json();

  setProducts(data.products || []);
  setLoading(false);
}

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type StockLevel = {
  warehouseId: string;
  warehouseName: string;
  warehouseLocation: string;
  total: number;
  reserved: number;
  available: number;
};

type Product = {
  id: string;
  name: string;
  sku: string;
  description: string;
  imageUrl: string;
  stockLevels: StockLevel[];
};

type ReserveState = {
  productId: string;
  warehouseId: string;
  loading: boolean;
  error?: string;
};

export default function HomePage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [reserveState, setReserveState] = useState<ReserveState | null>(null);

  async function fetchProducts() {
    const res = await fetch("/api/products");
    const data = await res.json();
    setProducts(data.products || []);
    setLoading(false);
  }

  useEffect(() => { fetchProducts(); }, []);

  async function handleReserve(productId: string, warehouseId: string) {
    setReserveState({ productId, warehouseId, loading: true });
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, warehouseId, quantity: 1 }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = res.status === 409
          ? `Not enough stock — only ${data.available} unit(s) available.`
          : (data.error || "Failed to reserve.");
        setReserveState({ productId, warehouseId, loading: false, error: msg });
        return;
      }
      router.push(`/reservation/${data.id}`);
    } catch {
      setReserveState({ productId, warehouseId, loading: false, error: "Network error. Try again." });
    }
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', flexDirection: 'column', gap: 16 }}>
        <div style={{ width: 40, height: 40, border: '2px solid var(--border)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>Loading inventory…</span>
      </div>
    );
  }

  return (
    <div className="fade-in">
      <div style={{ marginBottom: 40 }}>
        <h1 className="font-display" style={{ fontSize: 36, marginBottom: 8, letterSpacing: '-0.02em' }}>
          Product Catalogue
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: 15 }}>
          Reserve stock from any warehouse. Reservations expire in 10 minutes.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 20 }}>
        {products.map((product) => {
          const totalAvailable = product.stockLevels.reduce((sum, s) => sum + s.available, 0);
          return (
            <div key={product.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ height: 180, background: 'var(--surface-2)', position: 'relative', overflow: 'hidden' }}>
                {product.imageUrl && (
                  <img src={product.imageUrl} alt={product.name} style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.85 }} />
                )}
                <div style={{ position: 'absolute', top: 12, right: 12 }}>
                  <span className={`badge ${totalAvailable > 0 ? 'badge-confirmed' : 'badge-released'}`}>
                    {totalAvailable > 0 ? `${totalAvailable} available` : 'Out of stock'}
                  </span>
                </div>
              </div>

              <div style={{ padding: 20 }}>
                <div style={{ marginBottom: 4 }}>
                  <span className="font-mono" style={{ fontSize: 11, color: 'var(--text-dim)' }}>{product.sku}</span>
                </div>
                <h2 style={{ fontSize: 17, fontWeight: 600, marginBottom: 6, lineHeight: 1.3 }}>{product.name}</h2>
                <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 20, lineHeight: 1.5 }}>{product.description}</p>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16, marginBottom: 16 }}>
                  <p style={{ fontSize: 11, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
                    Stock by warehouse
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {product.stockLevels.map((s) => {
                      const key = `${product.id}-${s.warehouseId}`;
                      const isReserving = reserveState?.productId === product.id && reserveState?.warehouseId === s.warehouseId && reserveState?.loading;
                      const errorMsg = reserveState?.productId === product.id && reserveState?.warehouseId === s.warehouseId ? reserveState?.error : null;
                      return (
                        <div key={key}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 500 }}>{s.warehouseName}</div>
                              <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{s.warehouseLocation}</div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: 13, fontWeight: 600, color: s.available > 0 ? 'var(--success)' : 'var(--danger)' }}>
                                  {s.available} / {s.total}
                                </div>
                                <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>avail / total</div>
                              </div>
                              <button
                                className="btn-primary"
                                style={{ padding: '6px 14px', fontSize: 13, minWidth: 80 }}
                                disabled={s.available === 0 || !!isReserving}
                                onClick={() => handleReserve(product.id, s.warehouseId)}
                              >
                                {isReserving ? '…' : 'Reserve'}
                              </button>
                            </div>
                          </div>
                          {errorMsg && (
                            <div className="error-banner" style={{ marginTop: 8, padding: '8px 12px', fontSize: 12 }}>
                              ⚠ {errorMsg}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
