"use client";
import dynamic from "next/dynamic";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ToDo } from "@/lib/board/extract";
import { Hinge } from "./Hinge";

export type BoardProps = { lessonId: string; title: string; kicker: string; fileName: string; exercise: string | null; back: string };
export type CanvasProps = BoardProps & { panel: boolean; setPanel: (open: boolean) => void; setTodo: (t: ToDo) => void; hand: React.RefObject<Hand | null> };
/** What the canvas can be asked to do from outside it. */
export type Hand = { leave: () => void; show: (section: string) => void; handIn: () => Promise<void> };

/** The board as the panel beside it sees it: what is still to do (null until it has opened), and how to hand it in.
 *  Null where a lesson has no board. */
export const BoardContext = createContext<{ todo: ToDo | null; show: Hand["show"]; handIn: Hand["handIn"] } | null>(null);
export const useBoard = () => useContext(BoardContext);

// Excalidraw draws on a canvas and cannot be rendered on the server
const BoardCanvas = dynamic(() => import("./BoardCanvas"), { ssr: false, loading: () => <div className="board-wait">Laying out the board…</div> });

/** A lesson at work: its whiteboard fills the window, and what there is to read stands in a panel beside it. */
export function Board({ children, ...props }: BoardProps & { children: React.ReactNode }) {
  const [panel, setPanel] = useState(true);
  const [todo, setTodo] = useState<ToDo | null>(null);
  const hand = useRef<Hand | null>(null);
  const board = useMemo(
    () => ({
      todo,
      show: (id: string) => hand.current?.show(id),
      handIn: async () => {
        if (!hand.current) throw new Error("The board is still opening. Try again in a moment.");
        await hand.current.handIn();
      },
    }),
    [todo],
  );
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
      <aside className="lesson-panel" aria-label="The lesson" hidden={!panel} onClickCapture={(e) => (e.target as HTMLElement).closest("a") && hand.current?.leave()}>
        <button className="btn small alt panel-close" onClick={() => keep(false)}>Back to the board</button>
        <BoardContext.Provider value={board}>{children}</BoardContext.Provider>
      </aside>
      {panel && <Hinge />}
      <div className="board-work">
        <BoardCanvas {...props} panel={panel} setPanel={keep} setTodo={setTodo} hand={hand} />
      </div>
    </div>
  );
}
