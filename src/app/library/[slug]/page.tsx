import { redirect } from "next/navigation";
import { courseHref } from "@/lib/links";

/** Old course links open the course on the Study page instead. A #module-3 or #capstone hash survives the redirect. */
export default async function CoursePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ unlock?: string }> }) {
  const { slug } = await params;
  const { unlock } = await searchParams;
  redirect(courseHref(slug, unlock ? `&unlock=${encodeURIComponent(unlock)}` : ""));
}
