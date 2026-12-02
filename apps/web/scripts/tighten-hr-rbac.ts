import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const role = await prisma.role.findUnique({ where: { name: "HR Admin" } });
  if (!role) {
    console.log("HR Admin role not found — skip");
    return;
  }
  await prisma.rolePermission.upsert({
    where: { roleId_area: { roleId: role.id, area: "roles" } },
    update: { level: "VIEW" },
    create: { roleId: role.id, area: "roles", level: "VIEW" },
  });
  console.log("HR Admin: roles=VIEW (staff edit unchanged)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
