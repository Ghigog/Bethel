# Prompts

Before changing how Claude teaches, read [the teaching research](../docs/teaching-research/README.md): what the evidence says, what is decided and what is only proposed.

The teaching prompts are the vault's originals, **word for word**, in `original/` (copied from the vault's
`02_Prompts`, `01_Templates` and `04_Documentation`). Nothing in them is trimmed or rewritten, with one exception Nico asked for (December 2026): the Theoretical Anchor
line of `2. PROTOCOLUS.md` now asks for a formula only where the field genuinely uses one and the student will calculate with it in that lesson, explained in plain English.

Each Claude call gets: the original prompt, a short note that the app does the file handling, the method document
(Process for Experiential Pedagogy), the matching template, the Obsidian Structure Reference Guide, and the small
output adapter in `adapters/` (how to hand the result back to the app). `adapters/place.md` goes with every call, with the place
the student gave in Settings: courses must fit their hemisphere, seasons and climate, and assume none when no place is given. `adapters/viva.md` also
sets how strict the Examiner is, how he marks the student's whiteboard (green, red and blue pen) and how missing work weighs on the verdict. `adapters/protocolus.md` also asks that a lesson start, where the subject allows it, from a situation the student can picture, told with the weight the
matter deserves; the lecture tells it and the Viva moves the idea to a new case. `adapters/lecture.md` is Bethel's own and stands alone: it plans the lecture a teacher
gives on the whiteboard, in the professor's own words (each line names the lesson sentences it says, and is checked against them). `examples/` holds a finished Civilization
lesson (with its Exercise I) and Viva Voce: the fixed house standard every new lesson is matched against.

| Original | Runs when |
| --- | --- |
| 1. ARCHITECTUS | You draft a new course from New course on the shelf |
| 2. PROTOCOLUS | You unlock a module: Lesson Map plan, then each lesson file in full |
| 3. EXERCITIUM | Right after each lesson: its one exercise, written from the lesson's Lab Protocol and KPI, which are notes the student never sees. PROTOCOLUS then lays out the whiteboard from the exercise, and checks it: any required work without a place on the board gets a section |
| 4. VIVA VOCE | You sit a Viva Voce in the Examination Hall |

HORARIUM is done by the app itself (plain date maths), and SIMULACRUM waits until after version 1.
To change how Claude teaches, edit the file in `original/` here (and in the vault, if you keep both).
