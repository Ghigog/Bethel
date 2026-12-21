import { redirect } from "next/navigation";
import { NEW_COURSE } from "@/lib/links";

/** The old Drafting Table: a new course starts on the Study page now. */
export default function NewCourse() {
  redirect(NEW_COURSE);
}
