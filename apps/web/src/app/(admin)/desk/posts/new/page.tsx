import { requirePage } from "@/lib/admin-guard";
import { loadEditorData } from "@/lib/editor-data";
import PostEditor from "@/components/admin/PostEditor";

export const metadata = { title: "Create news article" };
export const dynamic = "force-dynamic";

export default async function NewPost() {
  const { canEdit, ctx } = await requirePage("editor");
  const data = await loadEditorData(ctx);
  return (
    <PostEditor
      canEdit={canEdit}
      categories={data.categories}
      locations={data.locations}
      userCounts={data.userCounts}
      totalReaders={data.totalReaders}
      byline={data.byline}
      designation={data.designation}
      verified={data.verified}
      scope={data.scope}
      story={{
        kind: "NEWS",
        reach: "LOCAL",
        categoryId: "",
        locationId: "",
        heroUrl: "",
        videoUrl: "",
        sourceUrl: "",
        breaking: false,
        pushOnPublish: true,
        scheduledAt: "",
        editions: [{ language: "en", headline: "", body: "" }],
      }}
    />
  );
}
