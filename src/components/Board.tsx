"use client";
import dynamic from "next/dynamic";

export type BoardProps = { lessonId: string; title: string; kicker: string; fileName: string; protocol: string | null };

// Excalidraw draws on a canvas and cannot be rendered on the server
const BoardCanvas = dynamic(() => import("./BoardCanvas"), { ssr: false, loading: () => <div className="board-wait">Laying out the board…</div> });

export function Board(props: BoardProps) {
  return (
    <div className="board">
      <BoardCanvas {...props} />
    </div>
  );
}
