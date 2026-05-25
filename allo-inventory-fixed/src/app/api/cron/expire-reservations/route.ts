import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// This endpoint is called by Vercel Cron (configured in vercel.json)
// every minute to release expired reservations.
// Protected by a shared secret to prevent unauthorized calls.
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const expectedSecret = `Bearer ${process.env.CRON_SECRET}`;

  if (process.env.CRON_SECRET && authHeader !== expectedSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = new Date();

    // Find all expired PENDING reservations
    const expired = await prisma.reservation.findMany({
      where: {
        status: "PENDING",
        expiresAt: { lt: now },
      },
      select: {
        id: true,
        productId: true,
        warehouseId: true,
        quantity: true,
      },
    });

    if (expired.length === 0) {
      return NextResponse.json({ released: 0, message: "No expired reservations" });
    }

    // Release each in a transaction
    let released = 0;
    for (const r of expired) {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          UPDATE "Reservation"
          SET status = 'RELEASED', "releasedAt" = NOW(), "updatedAt" = NOW()
          WHERE id = ${r.id} AND status = 'PENDING'
        `;
        await tx.$executeRaw`
          UPDATE "StockLevel"
          SET reserved = GREATEST(reserved - ${r.quantity}, 0), "updatedAt" = NOW()
          WHERE "productId" = ${r.productId} AND "warehouseId" = ${r.warehouseId}
        `;
      });
      released++;
    }

    console.log(`Cron: Released ${released} expired reservations`);
    return NextResponse.json({ released, message: `Released ${released} expired reservations` });
  } catch (error) {
    console.error("Cron job error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
