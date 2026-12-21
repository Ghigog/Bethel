import { redirect } from "next/navigation";

/** The board is the lesson's own screen now; links kept from before still arrive. */
export default async function BoardPage({ params }: { params: Promise<{ id: string[] }> }) {
  redirect(`/lesson/${(await params).id.join("/")}`);
}
