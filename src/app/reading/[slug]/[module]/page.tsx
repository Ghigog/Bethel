import { redirect } from "next/navigation";
import { courseHref } from "@/lib/links";

/** There is no reading page any more: a module's books are listed, and ticked off, on the course itself. */
export default async function ReadingPage({ params }: { params: Promise<{ slug: string; module: string }> }) {
  const { slug, module } = await params;
  redirect(courseHref(slug, `#module-${encodeURIComponent(module)}`));
}
