"use client";
import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ToDo } from "@/lib/board/extract";
import type { Mark, TallyRow } from "@/lib/board/marks";
import type { Professor } from "@/lib/professor";
import type { At } from "@/lib/times";
import { Hinge } from "./Hinge";
import { useMeter } from "./useMeter";
import { tr } from "@/lib/i18n";

/** The exercise as notes on the board: the Briefing above the work, each Troubleshooting item beside its section, the Socratic Friction below. HTML. */
export type BoardNotes = { title: string; briefing: string; troubles: { title: string; html: string; section: string }[]; friction: string };
export type BoardProps = { lessonId: string; /** the course's professor, who marks it */ by: Professor | null; title: string; kicker: string; fileName: string; exercise: string | null; /** the exercise pinned beside the work, in place of `exercise` */ notes?: BoardNotes | null; back: string; /** the whole lesson, to be read beside the board */ reading: React.ReactNode; /** not yet read or heard to its end */ unread: boolean; /** a lesson without a lecture has one planned as it opens */ teach: boolean; /** nothing has been done on it yet */ untouched: boolean; /** a Viva Voce is open: the board is with the Examiner */ held?: boolean };
/** The marks on the board, with the summary that goes with them once it is written. */
export type SetMarks = (m: Mark[] | null, tally?: TallyRow[]) => void;
export type CanvasProps = Omit<BoardProps, "held" | "untouched"> & { /** the Viva Voce stands open beside the board */ panel: boolean; setPanel: (open: boolean) => void; door: Door; setTodo: (t: ToDo) => void; hand: React.RefObject<Hand | null>; /** the Examiner's marks, drawn over the board; null for none */ marks: Mark[] | null; /** what he found in each section, in a few words */ tally: TallyRow[]; setMarks: SetMarks; /** with the Examiner: nothing on it can be changed */ held: boolean };
/** The Viva Voce as its button shows it: shut until the board is done, ready to begin, under way (or being asked for), passed. */
export type Door = "shut" | "ready" | "open" | "past";
/** What the canvas can be asked to do from outside it. */
export type Hand = { leave: () => void; /** bring a slide of the board into view: a section by its id, "briefing", "exercise" or "friction"; null for the whole board */ show: (slide: string | null) => void; handIn: () => Promise<void>; /** the part of the lesson the student is at, given what they last touched */ at: (touched: Element | null) => At };

/** The board as the panel beside it sees it: what is still to do (null until it has opened), and how to hand it in.
 *  Null where a lesson has no board. */
export const BoardContext = createContext<{
  todo: ToDo | null;
  show: Hand["show"];
  handIn: Hand["handIn"];
  /** the Examiner's marks on the board (null for none); the canvas loads the ones kept beside the board, and the Viva sets new ones */
  marks: Mark[] | null;
  setMarks: SetMarks;
  /** the board is with the Examiner while a Viva Voce is open, and cannot be changed */
  held: boolean;
  setHeld: (held: boolean) => void;
  /** whether the Viva Voce stands open beside the board */
  panel: boolean;
  setDoor: (d: Door) => void;
  /** the question the Viva Voce has put to the student, whose time it then is; null while the professor reads; undefined with none open */
  asking: React.RefObject<string | null | undefined>;
} | null>(null);
export const useBoard = () => useContext(BoardContext);

// Excalidraw draws on a canvas and cannot be rendered on the server
const BoardCanvas = dynamic(() => import("./BoardCanvas"), { ssr: false, loading: () => <div className="board-wait">{tr("Laying out the board…")}</div> });

/** A lesson at work: its whiteboard fills the window, and the Viva Voce opens in a panel beside it. */
export function Board({ children, held: heldAtFirst = false, untouched, ...props }: BoardProps & { children: React.ReactNode }) {
  const [panel, setPanel] = useState(heldAtFirst);
  const [door, setDoor] = useState<Door>("shut");
  const [todo, setTodo] = useState<ToDo | null>(null);
  const [marks, putMarks] = useState<Mark[] | null>(null);
  const [tally, setTally] = useState<TallyRow[]>([]);
  const setMarks = useCallback<SetMarks>((m, t = []) => {
    putMarks(m);
    setTally(t);
  }, []);
  const [held, setHeld] = useState(heldAtFirst);
  const hand = useRef<Hand | null>(null);
  const asking = useRef<string | null | undefined>(undefined);
  // looking back at the board to answer a question is part of answering it
  useMeter(props.lessonId, untouched, (touched) => (asking.current !== undefined ? { id: asking.current } : (hand.current?.at(touched) ?? { id: null })));
  const board = useMemo(
    () => ({
      todo,
      show: (id: string | null) => hand.current?.show(id),
      handIn: async () => {
        if (!hand.current) throw new Error(tr("The board is still opening. Try again in a moment."));
        await hand.current.handIn();
      },
      marks,
      setMarks,
      held,
      setHeld,
      panel,
      setDoor,
      asking,
    }),
    [todo, marks, setMarks, held, panel],
  );
  return (
    <div className="board">
      <aside className="lesson-panel" aria-label={tr("Viva Voce")} hidden={!panel} onClickCapture={(e) => (e.target as HTMLElement).closest("a") && hand.current?.leave()}>
        <button className="btn small alt panel-close" onClick={() => setPanel(false)}>{tr("Close")}</button>
        <BoardContext.Provider value={board}>{children}</BoardContext.Provider>
      </aside>
      {panel && <Hinge />}
      <div className="board-work">
        <BoardCanvas {...props} panel={panel} setPanel={setPanel} door={door} setTodo={setTodo} hand={hand} marks={marks} tally={tally} setMarks={setMarks} held={held} />
      </div>
    </div>
  );
}
