import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { CreateReservationSchema } from "@/lib/schemas";

const RESERVATION_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateReservationSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { productId, warehouseId, quantity } = parsed.data;
    const idempotencyKey = req.headers.get("Idempotency-Key");

    // --- Idempotency check (bonus) ---
    if (idempotencyKey && redis) {
      const cached = await redis.get(`idempotency:reserve:${idempotencyKey}`);
      if (cached) {
        return NextResponse.json(JSON.parse(cached), {
          status: 200,
          headers: { "X-Idempotent-Replay": "true" },
        });
      }
    }

    // --- Atomic reservation using a transaction with raw SQL for SELECT FOR UPDATE ---
    // This is the concurrency-critical section.
    // We use SELECT ... FOR UPDATE to lock the stock row, preventing
    // two concurrent requests from both seeing available > 0 simultaneously.
    const result = await prisma.$transaction(async (tx) => {
      // Lock the specific stock row for this product+warehouse
      const stockRows = await tx.$queryRaw<
        Array<{ id: string; total: number; reserved: number }>
      >`
        SELECT id, total, reserved
        FROM "StockLevel"
        WHERE "productId" = ${productId} AND "warehouseId" = ${warehouseId}
        FOR UPDATE
      `;

      if (stockRows.length === 0) {
        return { error: "Stock record not found", status: 404 } as const;
      }

      const stock = stockRows[0];
      const available = stock.total - stock.reserved;

      if (available < quantity) {
        return {
          error: "Not enough stock available",
          available,
          requested: quantity,
          status: 409,
        } as const;
      }

      // Atomically increment reserved
      await tx.$executeRaw`
        UPDATE "StockLevel"
        SET reserved = reserved + ${quantity}, "updatedAt" = NOW()
        WHERE id = ${stock.id}
      `;

      const expiresAt = new Date(Date.now() + RESERVATION_WINDOW_MS);

      const reservation = await tx.reservation.create({
        data: {
          productId,
          warehouseId,
          quantity,
          status: "PENDING",
          expiresAt,
          idempotencyKey: idempotencyKey ?? null,
        },
        include: {
          product: { select: { name: true, sku: true } },
          warehouse: { select: { name: true, location: true } },
        },
      });

      return { reservation, status: 201 } as const;
    });

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error, ...(result.status === 409 ? { available: result.available, requested: result.requested } : {}) },
        { status: result.status }
      );
    }

    const responseBody = {
      id: result.reservation.id,
      productId: result.reservation.productId,
      productName: result.reservation.product.name,
      warehouseId: result.reservation.warehouseId,
      warehouseName: result.reservation.warehouse.name,
      quantity: result.reservation.quantity,
      status: result.reservation.status,
      expiresAt: result.reservation.expiresAt.toISOString(),
      createdAt: result.reservation.createdAt.toISOString(),
    };

    // Cache for idempotency
    if (idempotencyKey && redis) {
      await redis.setex(
        `idempotency:reserve:${idempotencyKey}`,
        3600, // 1 hour TTL
        JSON.stringify(responseBody)
      );
    }

    return NextResponse.json(responseBody, { status: 201 });
  } catch (error) {
    console.error("POST /api/reservations error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
