import { redirect } from "next/navigation";

export const metadata = { title: "Reader tips" };

/** Tips UI removed — keep route so old bookmarks land safely. */
export default function TipsPage() {
  redirect("/admin");
}
