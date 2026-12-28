import { NextResponse } from "next/server";
import { readLecture } from "@/lib/server/lecture";
import { allLessons } from "@/lib/server/vault";

const MOST = 3;

/* GET /api/lecture-ahead  { lectures }: those the student may open next, so the browser can make their voice beforehand */
export async function GET() {
  const lectures = [];
  for (const l of allLessons()) {
    if (l.completed || !l.board) continue;
    const lecture = readLecture(l);
    if (lecture && lectures.push(lecture) === MOST) break;
  }
  return NextResponse.json({ lectures }, { headers: { "Cache-Control": "no-store" } });
}
