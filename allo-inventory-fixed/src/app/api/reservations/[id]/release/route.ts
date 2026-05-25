import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const reservations = await tx.$queryRaw<
        Array<{
          id: string;
          status: string;
          productId: string;
          warehouseId: string;
          quantity: number;
        }>
      >`
        SELECT id, status, "productId", "warehouseId", quantity
        FROM "Reservation"
        WHERE id = ${id}
        FOR UPDATE
      `;

      if (reservations.length === 0) {
        return { error: "Reservation not found", status: 404 } as const;
      }

      const reservation = reservations[0];

      if (reservation.status === "RELEASED") {
        return { message: "Already released", status: 200 } as const;
      }

      if (reservation.status === "CONFIRMED") {
        return { error: "Cannot release a confirmed reservation", status: 409 } as const;
      }

      // Release: give units back to available pool
      await tx.$executeRaw`
        UPDATE "StockLevel"
        SET reserved = GREATEST(reserved - ${reservation.quantity}, 0), "updatedAt" = NOW()
        WHERE "productId" = ${reservation.productId} AND "warehouseId" = ${reservation.warehouseId}
      `;

      const updated = await tx.reservation.update({
        where: { id },
        data: { status: "RELEASED", releasedAt: new Date() },
      });

      return { reservation: updated, status: 200 } as const;
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    if ("message" in result) {
      return NextResponse.json({ message: result.message });
    }

    return NextResponse.json({
      id: result.reservation.id,
      status: result.reservation.status,
      releasedAt: result.reservation.releasedAt?.toISOString(),
    });
  } catch (error) {
    console.error("POST /api/reservations/:id/release error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
