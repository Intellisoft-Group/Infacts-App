import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { ADMIN_AREAS } from "@/lib/tokens";
import RolesEditor from "@/components/admin/RolesEditor";

export const metadata = { title: "Roles & permissions" };
export const dynamic = "force-dynamic";

export default async function RolesPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const { canEdit } = await requirePage("roles");
  const sp = await searchParams;
  const roles = await prisma.role.findMany({
    orderBy: { createdAt: "asc" },
    include: { permissions: true, _count: { select: { staff: true } } },
  });
  return (
    <RolesEditor
      canEdit={canEdit}
      initialRole={sp.role}
      areas={[...ADMIN_AREAS]}
      roles={roles.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        staffCount: r._count.staff,
        permissions: Object.fromEntries(r.permissions.map((p) => [p.area, p.level])),
      }))}
    />
  );
}
