import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const r = await prisma.$executeRawUnsafe(`
    UPDATE "Location"
    SET name = btrim(regexp_replace(regexp_replace(name, '[^\\x20-\\x7E]+', ' ', 'g'), '\\s+', ' ', 'g'))
    WHERE name ~ '[^\\x20-\\x7E]'
  `);
  console.log("bulk cleaned rows", r);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
