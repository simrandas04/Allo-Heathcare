import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding database...");

  // Warehouses
  const mumbai = await prisma.warehouse.upsert({
    where: { id: "wh-mumbai-001" },
    update: {},
    create: {
      id: "wh-mumbai-001",
      name: "Mumbai Central",
      location: "Mumbai, Maharashtra",
    },
  });

  const delhi = await prisma.warehouse.upsert({
    where: { id: "wh-delhi-001" },
    update: {},
    create: {
      id: "wh-delhi-001",
      name: "Delhi North",
      location: "Delhi, NCR",
    },
  });

  const bangalore = await prisma.warehouse.upsert({
    where: { id: "wh-blr-001" },
    update: {},
    create: {
      id: "wh-blr-001",
      name: "Bangalore Tech Park",
      location: "Bengaluru, Karnataka",
    },
  });

  // Products
  const products = [
    {
      id: "prod-001",
      name: "Sony WH-1000XM5 Headphones",
      sku: "SONY-WH1000XM5",
      description: "Industry-leading noise cancelling wireless headphones",
      imageUrl: "https://images.unsplash.com/photo-1618366712010-f4ae9c647dcb?w=400",
    },
    {
      id: "prod-002",
      name: "Apple AirPods Pro (2nd Gen)",
      sku: "APPLE-APP2",
      description: "Active noise cancellation with Adaptive Transparency",
      imageUrl: "https://images.unsplash.com/photo-1603351154351-5e2d0600bb77?w=400",
    },
    {
      id: "prod-003",
      name: "Samsung Galaxy Watch 6",
      sku: "SAMSG-GW6-44",
      description: "Advanced health monitoring smartwatch, 44mm",
      imageUrl: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=400",
    },
    {
      id: "prod-004",
      name: "Logitech MX Master 3S",
      sku: "LOGI-MXM3S",
      description: "Advanced wireless mouse for professionals",
      imageUrl: "https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?w=400",
    },
  ];

  for (const p of products) {
    await prisma.product.upsert({
      where: { id: p.id },
      update: {},
      create: p,
    });
  }

  // Stock levels
  const stockData = [
    { productId: "prod-001", warehouseId: mumbai.id, total: 5, reserved: 0 },
    { productId: "prod-001", warehouseId: delhi.id, total: 3, reserved: 0 },
    { productId: "prod-001", warehouseId: bangalore.id, total: 2, reserved: 0 },
    { productId: "prod-002", warehouseId: mumbai.id, total: 8, reserved: 0 },
    { productId: "prod-002", warehouseId: delhi.id, total: 1, reserved: 0 },
    { productId: "prod-002", warehouseId: bangalore.id, total: 4, reserved: 0 },
    { productId: "prod-003", warehouseId: mumbai.id, total: 2, reserved: 0 },
    { productId: "prod-003", warehouseId: bangalore.id, total: 6, reserved: 0 },
    { productId: "prod-004", warehouseId: mumbai.id, total: 10, reserved: 0 },
    { productId: "prod-004", warehouseId: delhi.id, total: 5, reserved: 0 },
    { productId: "prod-004", warehouseId: bangalore.id, total: 1, reserved: 0 },
  ];

  for (const s of stockData) {
    await prisma.stockLevel.upsert({
      where: {
        productId_warehouseId: {
          productId: s.productId,
          warehouseId: s.warehouseId,
        },
      },
      update: {},
      create: s,
    });
  }

  console.log("Seeding complete!");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
