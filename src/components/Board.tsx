"use client";
import dynamic from "next/dynamic";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ToDo } from "@/lib/board/extract";
import type { Mark } from "@/lib/board/marks";
import { Hinge } from "./Hinge";

/** The exercise as notes on the board: the Briefing above the work, each Troubleshooting item beside its section, the Socratic Friction below. HTML. */
export type BoardNotes = { title: string; briefing: string; troubles: { title: string; html: string; section: string }[]; friction: string };
export type BoardProps = { lessonId: string; title: string; kicker: string; fileName: string; exercise: string | null; /** the exercise pinned beside the work, in place of `exercise` */ notes?: BoardNotes | null; back: string; /** a Viva Voce is open: the board is with the Examiner */ held?: boolean };
export type CanvasProps = Omit<BoardProps, "held"> & { panel: boolean; setPanel: (open: boolean) => void; setTodo: (t: ToDo) => void; hand: React.RefObject<Hand | null>; /** the Examiner's marks, drawn over the board; null for none */ marks: Mark[] | null; setMarks: (m: Mark[] | null) => void; /** with the Examiner: nothing on it can be changed */ held: boolean };
/** What the canvas can be asked to do from outside it. */
export type Hand = { leave: () => void; /** bring a slide of the board into view: a section by its id, "briefing", "exercise" or "friction"; null for the whole board */ show: (slide: string | null) => void; handIn: () => Promise<void> };

/** The board as the panel beside it sees it: what is still to do (null until it has opened), and how to hand it in.
 *  Null where a lesson has no board. */
export const BoardContext = createContext<{
  todo: ToDo | null;
  show: Hand["show"];
  handIn: Hand["handIn"];
  /** the Examiner's marks on the board (null for none); the canvas loads the ones kept beside the board, and the Viva sets new ones */
  marks: Mark[] | null;
  setMarks: (m: Mark[] | null) => void;
  /** the board is with the Examiner while a Viva Voce is open, and cannot be changed */
  held: boolean;
  setHeld: (held: boolean) => void;
} | null>(null);
export const useBoard = () => useContext(BoardContext);

// Excalidraw draws on a canvas and cannot be rendered on the server
const BoardCanvas = dynamic(() => import("./BoardCanvas"), { ssr: false, loading: () => <div className="board-wait">Laying out the board…</div> });

/** A lesson at work: its whiteboard fills the window, and what there is to read stands in a panel beside it. */
export function Board({ children, held: heldAtFirst = false, ...props }: BoardProps & { children: React.ReactNode }) {
  const [panel, setPanel] = useState(true);
  const [todo, setTodo] = useState<ToDo | null>(null);
  const [marks, setMarks] = useState<Mark[] | null>(null);
  const [held, setHeld] = useState(heldAtFirst);
  const hand = useRef<Hand | null>(null);
  const board = useMemo(
    () => ({
      todo,
      show: (id: string | null) => hand.current?.show(id),
      handIn: async () => {
        if (!hand.current) throw new Error("The board is still opening. Try again in a moment.");
        await hand.current.handIn();
      },
      marks,
      setMarks,
      held,
      setHeld,
    }),
    [todo, marks, held],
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
        <BoardCanvas {...props} panel={panel} setPanel={keep} setTodo={setTodo} hand={hand} marks={marks} setMarks={setMarks} held={held} />
      </div>
    </div>
  );
}
