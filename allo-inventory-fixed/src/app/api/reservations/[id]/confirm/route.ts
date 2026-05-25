import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const idempotencyKey = req.headers.get("Idempotency-Key");

  // Idempotency check
  if (idempotencyKey && redis) {
    const cached = await redis.get(`idempotency:confirm:${idempotencyKey}`);
    if (cached) {
      return NextResponse.json(JSON.parse(cached), {
        status: 200,
        headers: { "X-Idempotent-Replay": "true" },
      });
    }
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock the reservation row to prevent double-confirm races
      const reservations = await tx.$queryRaw<
        Array<{
          id: string;
          status: string;
          expiresAt: Date;
          productId: string;
          warehouseId: string;
          quantity: number;
        }>
      >`
        SELECT id, status, "expiresAt", "productId", "warehouseId", quantity
        FROM "Reservation"
        WHERE id = ${id}
        FOR UPDATE
      `;

      if (reservations.length === 0) {
        return { error: "Reservation not found", status: 404 } as const;
      }

      const reservation = reservations[0];

      if (reservation.status === "CONFIRMED") {
        return { alreadyDone: true, status: 200 } as const;
      }

      if (reservation.status === "RELEASED") {
        return { error: "Reservation was already released", status: 410 } as const;
      }

      // Check expiry — lazy cleanup path
      if (new Date(reservation.expiresAt) < new Date()) {
        await tx.$executeRaw`
          UPDATE "Reservation"
          SET status = 'RELEASED', "releasedAt" = NOW(), "updatedAt" = NOW()
          WHERE id = ${id}
        `;
        // Return the held units to the available pool
        await tx.$executeRaw`
          UPDATE "StockLevel"
          SET reserved = GREATEST(reserved - ${reservation.quantity}, 0), "updatedAt" = NOW()
          WHERE "productId" = ${reservation.productId} AND "warehouseId" = ${reservation.warehouseId}
        `;
        return { error: "Reservation has expired", status: 410 } as const;
      }

      // Confirm: decrement both total and reserved.
      //
      // The stock accounting model:
      //   available = total - reserved
      //
      // On reserve:   reserved += Q  → available drops by Q (units held)
      // On confirm:   total    -= Q  → units permanently leave the warehouse
      //               reserved -= Q  → hold is lifted
      //
      // Net effect on available: (total-Q) - (reserved-Q) = total - reserved
      // i.e. available is UNCHANGED by confirm, which is correct — the units
      // were already unavailable to other shoppers since the reservation was made.
      //
      // If we only decremented reserved, total would stay high and available
      // would INCREASE after a confirmed sale — phantom stock for future shoppers.
      await tx.$executeRaw`
        UPDATE "StockLevel"
        SET
          total    = GREATEST(total    - ${reservation.quantity}, 0),
          reserved = GREATEST(reserved - ${reservation.quantity}, 0),
          "updatedAt" = NOW()
        WHERE "productId" = ${reservation.productId} AND "warehouseId" = ${reservation.warehouseId}
      `;

      const updated = await tx.reservation.update({
        where: { id },
        data: { status: "CONFIRMED", confirmedAt: new Date() },
        include: {
          product: { select: { name: true } },
          warehouse: { select: { name: true } },
        },
      });

      return { reservation: updated, status: 200 } as const;
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    if ("alreadyDone" in result) {
      return NextResponse.json({ message: "Already confirmed" });
    }

    const body = {
      id: result.reservation.id,
      status: result.reservation.status,
      confirmedAt: result.reservation.confirmedAt?.toISOString(),
      productName: result.reservation.product.name,
      warehouseName: result.reservation.warehouse.name,
      quantity: result.reservation.quantity,
    };

    if (idempotencyKey && redis) {
      await redis.setex(`idempotency:confirm:${idempotencyKey}`, 3600, JSON.stringify(body));
    }

    return NextResponse.json(body);
  } catch (error) {
    console.error("POST /api/reservations/:id/confirm error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
