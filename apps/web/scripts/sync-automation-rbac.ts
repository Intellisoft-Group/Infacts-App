/**
 * Grant the new `automation` area on existing roles without a full reseed.
 * Newsroom desk leads get EDIT/FULL; everyone else NONE (settings ≠ automation).
 *
 *   cd apps/web && npx tsx scripts/sync-automation-rbac.ts
 */
import { AccessLevel, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function automationLevel(roleName: string): AccessLevel {
  if (
    roleName === "Super Admin" ||
    roleName === "Editor-in-Chief" ||
    roleName === "Managing Editor"
  ) {
    return "FULL";
  }
  if (
    roleName === "Desk Editor" ||
    roleName === "Night Desk" ||
    roleName.startsWith("District Desk")
  ) {
    return "EDIT";
  }
  return "NONE";
}

async function main() {
  const roles = await prisma.role.findMany({ select: { id: true, name: true } });
  let upserted = 0;
  for (const role of roles) {
    const level = automationLevel(role.name);
    await prisma.rolePermission.upsert({
      where: { roleId_area: { roleId: role.id, area: "automation" } },
      update: { level },
      create: { roleId: role.id, area: "automation", level },
    });
    upserted += 1;
    console.log(`  ${role.name}: automation=${level}`);
  }
  console.log(`[automation-rbac] synced ${upserted} roles`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
