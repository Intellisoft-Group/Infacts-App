import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { bestEdition } from "@/lib/serializers";
import { PageHeader } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";
import PushComposer from "@/components/admin/PushComposer";

export const metadata = { title: "Push notifications" };
export const dynamic = "force-dynamic";

export default async function PushPage() {
  const { canEdit } = await requirePage("push");
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const [stories, readers, sentToday] = await Promise.all([
    prisma.story.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      take: 30,
      include: { editions: true },
    }),
    prisma.user.count({ where: { kind: "READER", guest: false } }),
    prisma.pushCampaign.findMany({ where: { sentAt: { gte: start } }, orderBy: { sentAt: "desc" }, take: 6 }),
  ]);
  return (
    <>
      <PageHeader title="Push notifications" subtitle={`${sentToday.length} sent today`} />
      <PushComposer
        canEdit={canEdit}
        readers={readers}
        stories={stories.map((s) => ({ id: s.id, headline: bestEdition(s)?.headline ?? "(untitled)" }))}
        sent={sentToday.map((p) => ({
          id: p.id,
          title: p.title,
          when: p.sentAt!.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }),
        }))}
      />
      <ResourceManager
        resource="push"
        title="History"
        canEdit={canEdit}
        hideCreate
        emptyText="No notifications yet"
        columns={[
          { key: "title", label: "Title", type: "strong" },
          { key: "body", label: "Message", type: "clip" },
          { key: "audience", label: "Audience", type: "chip" },
          { key: "status", label: "Status", type: "badge" },
          { key: "success", label: "FCM OK", type: "num" },
          { key: "attempted", label: "Tried", type: "num" },
          { key: "pruned", label: "Pruned", type: "num" },
          { key: "scheduledAt", label: "Scheduled", type: "date" },
          { key: "sentAt", label: "Sent", type: "date" },
        ]}
        fields={[
          { key: "title", label: "Title", required: true },
          { key: "body", label: "Message", type: "textarea", required: true },
          { key: "storyId", label: "Link to story ID (optional)", help: "Opens this story when tapped" },
          {
            key: "audience",
            label: "Audience",
            default: "all",
            help: "all, or loc:<locationId> for a place + towns under it",
          },
          { key: "scheduledAt", label: "Schedule (optional)", type: "datetime" },
        ]}
        rowActions={[
          {
            label: "Send now",
            tone: "primary",
            body: { action: "send" },
            confirm: "Send this notification now?",
            when: { key: "status", in: ["draft", "scheduled"] },
          },
          {
            label: "Retry send",
            tone: "primary",
            body: { action: "send" },
            confirm: "Retry FCM for this notification? Inbox rows will not be duplicated.",
            when: { key: "status", in: ["sending"] },
          },
        ]}
        filters={[
          {
            key: "status",
            label: "Status",
            options: [
              { value: "draft", label: "Draft" },
              { value: "scheduled", label: "Scheduled" },
              { value: "sending", label: "Sending" },
              { value: "sent", label: "Sent" },
            ],
          },
        ]}
      />
    </>
  );
}
