import { PrismaClient } from "@prisma/client";
import { DEFAULT_LEGAL } from "../src/lib/settings";

const prisma = new PrismaClient();

async function main() {
  const docs = {
    "legal.about": DEFAULT_LEGAL.about,
    "legal.privacy": DEFAULT_LEGAL.privacy,
    "legal.terms": DEFAULT_LEGAL.terms,
    "legal.contact": DEFAULT_LEGAL.contact,
  };
  for (const [key, doc] of Object.entries(docs)) {
    await prisma.appSetting.upsert({
      where: { key },
      update: { value: doc },
      create: { key, value: doc },
    });
    console.log("upserted", key);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
