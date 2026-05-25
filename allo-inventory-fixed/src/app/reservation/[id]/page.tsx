"use client";
import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";

type Reservation = {
  id: string;
  productId: string;
  productName: string;
  warehouseId: string;
  warehouseName: string;
  quantity: number;
  status: "PENDING" | "CONFIRMED" | "RELEASED";
  expiresAt: string;
  confirmedAt?: string;
  releasedAt?: string;
  createdAt: string;
};

function useCountdown(expiresAt: string | undefined, status: string) {
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!expiresAt || status !== "PENDING") return;

    function update() {
      const diff = Math.max(0, Math.floor((new Date(expiresAt!).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    }

    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [expiresAt, status]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const isUrgent = secondsLeft < 60;
  // Only show expired if the client countdown has hit zero — server is authoritative for actual state
  const isExpired = secondsLeft === 0 && status === "PENDING";

  return { secondsLeft, minutes, seconds, isUrgent, isExpired };
}

export default function ReservationPage() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;

  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<"confirm" | "release" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Always fetch from the API — this works on direct link, refresh, new tab, shared URL.
  // The GET /api/reservations/:id endpoint is cheap and always authoritative.
  useEffect(() => {
    fetch(`/api/reservations/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.id) setReservation(data);
        else setError(data.error || "Reservation not found.");
        setLoading(false);
      })
      .catch(() => {
        setError("Network error loading reservation.");
        setLoading(false);
      });
  }, [id]);

  const { minutes, seconds, isUrgent, isExpired } = useCountdown(
    reservation?.expiresAt,
    reservation?.status || ""
  );

  async function handleConfirm() {
    if (!reservation) return;
    setActionLoading("confirm");
    setError(null);
    try {
      const res = await fetch(`/api/reservations/${id}/confirm`, { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        if (res.status === 410) {
          setError("This reservation has expired. Units have been returned to stock.");
          setReservation((r) => r ? { ...r, status: "RELEASED" } : r);
        } else {
          setError(data.error || "Failed to confirm.");
        }
        setActionLoading(null);
        return;
      }

      setReservation((r) => r ? { ...r, status: "CONFIRMED", confirmedAt: data.confirmedAt } : r);
      setActionLoading(null);
    } catch {
      setError("Network error. Please try again.");
      setActionLoading(null);
    }
  }

  async function handleRelease() {
    if (!reservation) return;
    setActionLoading("release");
    setError(null);
    try {
      const res = await fetch(`/api/reservations/${id}/release`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to cancel.");
        setActionLoading(null);
        return;
      }
      setReservation((r) => r ? { ...r, status: "RELEASED" } : r);
      setActionLoading(null);
    } catch {
      setError("Network error. Please try again.");
      setActionLoading(null);
    }
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', flexDirection: 'column', gap: 16 }}>
        <div style={{ width: 40, height: 40, border: '2px solid var(--border)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!reservation) {
    return (
      <div style={{ maxWidth: 500, margin: '80px auto', textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
        <h2 className="font-display" style={{ fontSize: 24, marginBottom: 8 }}>Reservation Not Found</h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: 24, fontSize: 14 }}>
          {error || "This reservation may have expired or doesn't exist."}
        </p>
        <button className="btn-primary" onClick={() => router.push("/")}>Back to catalogue</button>
      </div>
    );
  }

  const status = reservation.status;

  return (
    <div className="fade-in" style={{ maxWidth: 560, margin: '0 auto' }}>
      <button
        onClick={() => router.push("/")}
        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 24, padding: 0 }}
      >
        ← Back to catalogue
      </button>

      <h1 className="font-display" style={{ fontSize: 32, marginBottom: 4, letterSpacing: '-0.02em' }}>
        Checkout
      </h1>
      <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 32 }}>
        Review your reservation before confirming.
      </p>

      <div className="card" style={{ padding: 24, marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
          <div>
            <div className="font-mono" style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 4 }}>
              {reservation.id.slice(0, 8).toUpperCase()}
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.2 }}>{reservation.productName}</h2>
          </div>
          <span className={`badge badge-${status.toLowerCase()}`}>{status}</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
          <div style={{ background: 'var(--surface-2)', padding: 14, borderRadius: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Warehouse</div>
            <div style={{ fontSize: 14, fontWeight: 500 }}>{reservation.warehouseName}</div>
          </div>
          <div style={{ background: 'var(--surface-2)', padding: 14, borderRadius: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Quantity</div>
            <div style={{ fontSize: 14, fontWeight: 500 }}>{reservation.quantity} unit{reservation.quantity !== 1 ? 's' : ''}</div>
          </div>
        </div>

        {status === "PENDING" && (
          <div style={{
            background: isExpired ? 'rgba(239,68,68,0.1)' : isUrgent ? 'rgba(245,158,11,0.1)' : 'var(--accent-dim)',
            border: `1px solid ${isExpired ? 'rgba(239,68,68,0.3)' : isUrgent ? 'rgba(245,158,11,0.3)' : 'rgba(108,99,255,0.2)'}`,
            borderRadius: 8,
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {isExpired ? 'Reservation expired' : 'Time remaining'}
            </div>
            <div
              className={`font-mono ${isUrgent ? 'countdown-urgent' : ''}`}
              style={{ fontSize: 22, fontWeight: 500, color: isExpired ? 'var(--danger)' : isUrgent ? 'var(--warning)' : 'var(--accent)' }}
            >
              {isExpired ? 'EXPIRED' : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`}
            </div>
          </div>
        )}

        {status === "CONFIRMED" && (
          <div style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 8, padding: '14px 16px', textAlign: 'center' }}>
            <div style={{ fontSize: 20, marginBottom: 4 }}>✓</div>
            <div style={{ fontSize: 14, color: 'var(--success)', fontWeight: 500 }}>Purchase confirmed!</div>
            {reservation.confirmedAt && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                {new Date(reservation.confirmedAt).toLocaleTimeString()}
              </div>
            )}
          </div>
        )}

        {status === "RELEASED" && (
          <div style={{ background: 'rgba(136,136,170,0.1)', border: '1px solid rgba(136,136,170,0.2)', borderRadius: 8, padding: '14px 16px', textAlign: 'center' }}>
            <div style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>Reservation cancelled</div>
            <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>Units have been returned to stock.</div>
          </div>
        )}
      </div>

      {error && (
        <div className="error-banner" style={{ marginBottom: 16 }}>
          ⚠ {error}
        </div>
      )}

      {status === "PENDING" && !isExpired && (
        <div style={{ display: 'flex', gap: 12 }}>
          <button
            className="btn-primary"
            style={{ flex: 1, padding: '14px' }}
            disabled={!!actionLoading}
            onClick={handleConfirm}
          >
            {actionLoading === "confirm" ? "Confirming…" : "Confirm purchase"}
          </button>
          <button
            className="btn-danger"
            style={{ flex: 1, padding: '14px' }}
            disabled={!!actionLoading}
            onClick={handleRelease}
          >
            {actionLoading === "release" ? "Cancelling…" : "Cancel"}
          </button>
        </div>
      )}

      {(status !== "PENDING" || isExpired) && (
        <button className="btn-primary" style={{ width: '100%', padding: '14px' }} onClick={() => router.push("/")}>
          Back to catalogue
        </button>
      )}
    </div>
  );
}
