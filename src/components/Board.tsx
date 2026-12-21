"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

export type BoardProps = { lessonId: string; title: string; kicker: string; fileName: string; protocol: string | null; back: string };
export type CanvasProps = BoardProps & { panel: boolean; setPanel: (open: boolean) => void; leaving: React.RefObject<(() => void) | null> };

// Excalidraw draws on a canvas and cannot be rendered on the server
const BoardCanvas = dynamic(() => import("./BoardCanvas"), { ssr: false, loading: () => <div className="board-wait">Laying out the board…</div> });

/** A lesson at work: its whiteboard fills the window, and what there is to read stands in a panel beside it. */
export function Board({ children, ...props }: BoardProps & { children: React.ReactNode }) {
  const [panel, setPanel] = useState(true);
  // set by the canvas: what to do before a link in the panel takes the student away from the board
  const leaving = useRef<(() => void) | null>(null);
  const KEY = "bethel:lesson-panel";
  useEffect(() => {
    if (window.localStorage.getItem(KEY) === "closed") setPanel(false);
  }, []);
  const keep = (open: boolean) => {
    setPanel(open);
    window.localStorage.setItem(KEY, open ? "open" : "closed");
  };
  return (
    <div className="board">
      <div className="board-work">
        <BoardCanvas {...props} panel={panel} setPanel={keep} leaving={leaving} />
      </div>
      <aside className="lesson-panel" aria-label="The lesson" hidden={!panel} onClickCapture={(e) => (e.target as HTMLElement).closest("a") && leaving.current?.()}>
        <button className="btn small alt panel-close" onClick={() => keep(false)}>Back to the board</button>
        {children}
      </aside>
    </div>
  );
}
