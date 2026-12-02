import { redirect } from "next/navigation";

/** Legacy URL — Contributors is a dedicated page. */
export default function ReportersRedirect() {
  redirect("/admin/contributors");
}
