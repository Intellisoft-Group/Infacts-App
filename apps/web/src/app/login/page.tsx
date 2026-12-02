import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Not found",
  robots: { index: false, follow: false },
};

/** Old /login path intentionally 404s so scanners do not discover the real staff URL. */
export default function LoginGone() {
  notFound();
}
