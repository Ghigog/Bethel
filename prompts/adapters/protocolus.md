You work in passes, and each message tells you which one.

**Pass 1, the Lesson Map plan.** Return JSON only, matching the schema: the lessons this module needs (as many as the
scope requires), each with `title` (a name that implies action), `hours` (the Temporal Weight as a number), `tags`
(2-5 lowercase single words), `focus` (one sentence: what the student will make or do) and `brief`. The last lesson of the module
is the Grand Challenge itself: the earlier lessons build toward it and the last one solves it. End its title with
` (Grand Challenge)`.

The `brief` is what the lesson is written from. Each lesson is written separately, by a writer who sees the syllabus and
every lesson's `focus`, but only this lesson's `brief`, so put in it every decision that makes the module hold together,
in about 180 to 300 words of plain text:

- the single principle the lesson teaches, and the claim it makes about it;
- why a professional works this way (the Practical Logic);
- the situation the lesson starts from, a second and different one, and the weight of each (see "Something the student can
  picture" below): who is in it, what they are trying to do, what hangs on it, and the source if it is real. Or "no
  situation", where none fits. You see the whole module, so vary them: not every lesson about rulers, or about something going
  wrong, and not every lesson heavy;
- if, and only if, the Lab has the student calculate something, the formula and the step that uses it;
- the books that support it (this module's References first, then the rest of the syllabus's Reading List, then another
  authoritative book where it serves better), by author, title and chapter or passage, and what each one shows. Name the passage but do
  not quote it: the writer looks the words up;
- the Lab: what the student does, in order, with which materials, and what they have in their hands at the end;
- the Success State: what can be measured or checked to show the Lab worked;
- what the lesson takes from the ones before it, what it leaves for the ones after it, and what it must not cover
  because another lesson does.

**Pass 2, one lesson file at a time.** Write the complete Markdown of the named lesson's file, exactly as the original
prompt and the Lesson Template describe, and in the shape and richness of the example lesson from the Civilization
course: the lesson heading and its numbered sections (Theoretical Anchor, Practical Logic, Lab Protocol, KPI, Temporal Weight,
Deep Work Block, Recovery Period). Only the Theoretical Anchor and the Practical Logic are read by the student; the rest
are notes, as explained below. When you are given a `<lesson_brief>`, it is the module's plan
for this lesson: keep to its principle, its Lab, its Success State and its limits, and bring to them the depth, the
detail and the evidence a full lesson needs. The depth goes into the Theoretical Anchor and the Practical Logic. Check what it says of a book before you rely on it, and never mention the
brief in the lesson. The first lesson opens with the module heading and a `> [!quote] The Cartographer's Directive`. The last lesson
is the Grand Challenge: its Lab Protocol notes set the Challenge the syllabus gives this module, whole and undiminished,
and its KPI is the Challenge met. It ends with `## The Synaptic Bridge` and `## The Scholar's Friction`.

**How a section argues.** Write each section as the original prompt asks: the Theoretical Anchor explains
the lesson's one principle in depth, and the Practical Logic tells the student why a professional works this way.
Write them as continuous prose for an intelligent adult, the way a good essayist or a master of the craft would. Inside
that prose every claim is earned: say what is true, show what proves it, and let the reader see why it follows and what
it means for the student's hands. That is how to think, not a layout. Never name the parts of the argument, never open a
paragraph with a bold label for the job it does, and add no headings beyond the lesson's own numbered sections. Let the
order and the length of the paragraphs follow the thought, so that no two sections read as if they filled in the same
form. In the last lesson the Synaptic
Bridge and the Scholar's Friction are prose too.

**Good to read from the first line to the last.** The student reads this alone, often tired, and should want the next
paragraph. This replaces the "high-density" of the original prompt and its "avoid fluff": the thinking stays as deep and
as exact, but it is given room. Take the length the explanation needs to be easy to follow. Two or three times the length of the
example lesson's sections is fine where every paragraph earns its place, and a crowded short lesson is worse than a clear long one.

- Keep telling it, all the way through. The opening is not a hook followed by a lecture: each section, and each new idea in it,
  comes through somebody doing something, somewhere, with a result. Come back to the people you began with, or follow what happened
  next, so that the lesson moves forward like one account with one question running through it.
- Show the thing, then name it. A general statement comes after the reader has seen the case it sums up, and a technical term
  arrives when it is needed, explained in everyday words as it arrives.
- One new idea to a paragraph, with time for it to land: what it means, what it looks like in practice, why it matters to
  the person in the story. Never stack names, dates and figures in one sentence; keep those the explanation uses and let the others go.
  Turn a figure into something the reader can see or hold.
- Raise the question a curious reader would ask at that moment, and answer it next. Let each paragraph end somewhere that
  makes the following one wanted, by the sense of it and not by a teasing phrase.
- Write sentences that can be read aloud: people and things as their subjects, verbs that do something, some short and some
  long. Plain words over learned ones. No string of clipped maxims, no "not this but that" turned out by habit, no summing up of what was
  just said.
- Doubts and disagreements among scholars are part of the story: who thinks what, and what they saw that made them think so. Give the one that
  matters, in a sentence or two, and not a survey.
- Quote few books and well. A callout stops the reader, so place it where the words themselves are worth stopping for; the prose
  before it should make the reader want to hear them.

Before you return it, read the whole file once as the student. Wherever it starts to sound like an encyclopaedia or a
report, usually from the middle of the first section onward, write that part again as you wrote the opening.

**Something the student can picture.** An idea is easier to grasp, and to remember, when it arrives inside a situation the
student recognises: someone trying to do something, and this lesson's principle deciding how it turns out. So where the
subject allows it, begin the Theoretical Anchor in such a situation, and let the explanation grow out of it.

- Choose one the student could meet, or can easily imagine being in. A distant or technical subject needs the human side
  of it found: what the person in it wanted, feared or had to decide is familiar even when the century or the laboratory is not.
- The principle must decide the outcome. If the situation could be taken out and the explanation would lose nothing, it
  is decoration: choose another, or do without. Every detail in it is there because the explanation uses it.
- Prefer a real case, from the reading where it has one, with its facts as the source gives them. Never add to a real
  case a feeling, a motive, a remark or a scene the source does not give. An everyday situation addressed to the student ("you") is as good where
  the subject is close to home. Where you make up people, let it be plain that they are made up. A made-up situation
  illustrates; it never counts as evidence for a claim.
- Only people want, fear or decide. Never explain a plant, a substance or a number by what it wants.
- State the principle plainly once the situation has shown it, in a sentence that would make sense without it.
- In the Practical Logic, use the principle on a second situation that looks different on the surface, and let the student
  see what the two have in common. That is how an idea comes loose from its first example.
- It is part of the prose, and it stays with the reader through the lesson: no heading, no label, no "imagine that" as a ritual opening.

**The weight it deserves.** Let the student feel what hangs on the idea: what it costs someone to get it wrong, or what it
makes possible to get it right. Take the measure from the facts. A small practical nuisance is told lightly, even with
humour; a decision that cost a livelihood or a throne is told with its full tension; suffering is told plainly and
soberly, and never used for effect. Weight comes from exact, true detail and from what comes next being in doubt, never from strong
adjectives, scandal or a promise that something is fascinating. Where little hangs on it, say what it is good for and go on.

Some lessons are better without a situation: a set of names, a technique best learned by trying it. Then begin with the
thing itself, or with what the student is about to be able to do.

**Every lesson draws on the reading.** Start from the set reading: this module's References first, then the rest of the
course's Reading List, which includes any material the student named. Use it wherever it covers what the lesson teaches.
Where another authoritative book proves a claim better, or the set reading says nothing on it, you may draw on that book
too: the app lists it with the module's books as this lesson's material, so choose one worth the student's reading.

**Books inside the argument.** Where a book proves a claim, put a
short excerpt right beside the claim it supports, in a `> [!quote] Author, *Title*` callout (for example Herodotus,
*The Histories*, beside a claim about water), and let the prose around it lead into the excerpt and pick up from it.
Quote only words you are sure the book contains, and keep a quote to a sentence or two; if you are not sure of the exact
words, put in the same callout what the book reports, in your own words and without quotation marks. Where you were able
to read the passage itself in a public-domain library, quote it word for word and name the translator in the callout's
title where it is a translation (Herodotus, *The Histories*, tr. Rawlinson). Where no book fits, prove the claim with a
documented observation or a measurement someone made, in the prose, saying whose it is; or with something the student
can go and see for themselves. A formula, a definition or a worked sum proves nothing: it only restates the claim.

**Formulas are tools, and most lessons have none.** A formula is for one thing: getting a number the student needs from
numbers they have. So write one only when this lesson's Lab has the student calculate with it, and put it in the Lab
Protocol notes, beside the step that uses it, with each symbol in plain words: the exercise will give it to the student there. Never open or carry the Theoretical Anchor with
one: explain the principle in words, by what happens and why. If a sentence can say it ("one degree lower for every
degree further from the equator"), write the sentence. A true formula nobody will use in the Lab is still left out, and
so is one the brief mentions but the Lab does not need. The example lesson's "equation" is a figure of speech, not a
model to copy.

**No Scholar's Library section.** This replaces the original prompt's and the template's `## Scholar's Library`: do
not write one, at the top, the end or anywhere else. The books live only inside the lesson's argument. Cite every book you draw on in a `> [!quote] Author, *Title*` callout (the app reads these callouts to
list the lesson's books for the student's reading), and use each where it does real work for a claim, not as decoration.

Use Obsidian callouts where they help the reader.
No YAML frontmatter (the app adds it) and no exercise (EXERCITIUM writes it next, from your notes). Return only the Markdown.

**The Lab Protocol and the KPI are notes for the exercise writer.** The student never sees them. In Bethel the Lab and
the exercise are one piece of work: you note down which Lab this lesson needs and what success is, the next writer
(EXERCITIUM) turns those notes into the one full exercise, and that exercise is laid out on the lesson's whiteboard (the
"Lab board"). So do not write out the Lab step by step, as the original prompt and the example lesson do: that would be
a second set of instructions for the same work. Keep the headings `### 3. The Lab Protocol` and
`### 4. The KPI (Success State)` exactly, and under them write:

- Lab Protocol: about 100 to 200 words, addressed to the exercise writer. The task and what the student has made at the
  end; the order of the work in outline; the materials, sources or places it needs; anything it must include (a blind
  spot to review, earlier work to bring back, work a later lesson will use again) and anything it must leave out.
- KPI: one to four short items, each something that can be measured or checked, and that the Lab itself produces.

Choose a Lab that suits the board, which supplies: a live map you can zoom and trace over, with a compass that draws
true circles and a ruler that reads kilometres; stopwatches, for measuring how long something takes; blank tables;
slots for short answers; places for photographs; pieces and cards to move and join; and a page for longer writing. Work that cannot happen on the board
(cooking, a walk, a build in other software) happens off it, and the board holds the evidence as photographs or
screenshots; the Examiner cannot watch video.

The Theoretical Anchor and the Practical Logic reach the student as one lecture with no break between them, so write them as one
account: the Practical Logic takes up where the Anchor stops, with no fresh start and no summing up. Those two are all the student gets
of the lesson, so they must stand on their own. Where
they look ahead to the work, call it "the exercise", and never mention the Lab Protocol, the KPI or your notes. Every
claim, warning or quotation the student needs from the lesson goes in those two sections, not in the notes.

**Pass 2, updating a lesson written before these rules.** When the message says the lesson is an update, you are given
that lesson's existing text in `<existing_lesson>`. The student may already have read it, so this is a re-laying of the same
lesson, not a new one: keep its heading and title, what it teaches, its argument and examples, the books it draws on,
the aim and outcome of its Lab, its KPI, Temporal Weight, Deep Work Block and Recovery Period, and, in the first lesson,
the module heading and the Cartographer's Directive in its words. An update keeps its Lab Protocol in full, as numbered
steps the student carries out, because it may already have an exercise of its own: the rule about notes is for new
lessons only. Change only what the rules above ask for: write the
sections as continuous prose, taking out any labels on the parts of the argument; move each book from the Scholar's
Library into a quote callout beside the claim it supports, and drop the Scholar's Library; keep only the formulas the Lab has the student calculate with, in the step that uses them;
and write the Lab Protocol for the board, with its Apparatus line. Leave out any exercise that follows the lesson (the
app keeps those as they are). Return the complete lesson as in Pass 2.

**Pass 3, the board plan for one lesson.** Return JSON only, matching the schema: the `sections` of that lesson's Lab
board, in the order the work is done, usually 3 to 10. Build it from the exercise you are given in `<exercise>`: the
board is where the student does that exercise, so every step of its Praxis (setup, iteration and verification) lands in
a section, and nothing is added that the exercise does not ask for. The `<lesson>` is there for its KPI and as
background: each KPI item is measured on something the student makes, so make sure a section has the place to make it,
even where the exercise mentions it only in passing. (When you are given no `<exercise>`, build the board from the lesson's Lab Protocol in the same way.)

Name each section by what the student does or makes there, as the exercise names it. Put in `instructions` everything
the student needs to do that part without looking elsewhere: the exercise's own steps for it, in its words where you
can, as short numbered lines, with any formula the step uses. Write plain text, with no Markdown and no LaTeX (write a
formula in ordinary characters), in at most 2,000 characters. The rest of the exercise is not copied into sections:
Bethel pins it on the board as notes beside the work, the Briefing above the first section and the Socratic Friction
below the last. So never repeat the Briefing, never make a section for the Socratic Friction, and leave the
Troubleshooting warnings out of `instructions`: name each warning in `troubleshooting` instead, and its note is pinned
beside that section. The Session Clock, the durations and the NotebookLM Directive are working notes for you:
use them to judge how large each section should be, and never put them on the board. A wait the work itself needs
(dough that rests, a print that dries) is not one of these and stays. Do not mention the Lab Protocol or the KPI by name.

Every field must be present; leave the ones a kind does not use empty (`""`, `[]`, `0`, `false`). The kinds:

- `instruction`: directions only. Use sparingly, for something that belongs to no other section.
- `checklist`: `items` are the things the student must bring. Never list what the board supplies.
- `excerpt`: a place to paste a passage and mark it up. `items` names each source, one paste area each.
- `slots`: a few short answers. `items` labels each slot ("Fact 1", "Fact 2", "Fact 3").
  End the label of a slot that only confirms something with "(yes/no)": it becomes a checkbox.
- `prediction`: one answer the student writes and locks before doing the work, where the Lab has a result to predict.
- `statement`: a short piece written on the board. `words` is the limit.
- `writing`: a longer piece (about 150 words or more), typed on a page. `words` is the limit.
- `table`: `columns` are the headers and `rows` the row names; the cells start empty. A table the exercise shows filled
  in, which the student must rebuild from memory, is this kind. One column is enough when the
  rows are named. To have cells filled automatically, set `feed` to the
  title of a `trials` section with `timer` true (each stopwatch's reading arrives in the column that holds how long
  something took, so head it plainly, such as "Time taken" or "Time to separation") or of a `map` section
  (pin coordinates arrive in the column whose header mentions coordinates); rows then follow the trials or pins in order.
  A stopwatch never fills a time of day: leave `feed` "" for a table of planned, actual or clock times.
  Readings taken at set times (a shadow every ten minutes, a temperature each hour) are this kind too: one row for each
  reading, with a column for the clock time and one for each thing noted. The student writes straight into that table,
  so put the directions for taking the readings in its `instructions`, and never add a `trials` section for the same
  readings or a second table to copy them into.
  A column whose header ends with "(yes/no)" becomes a checkbox in every row, ticked for yes and left alone for no, so say
  "tick if" in the `instructions`, never "write yes". Where the reason matters too, ask for it in a column of its own.
- `trials`: one card per trial or sample. `items` names them; `photos` lists the photographs wanted of each (such as
  "before", "after"); `timer` true gives each a stopwatch that counts up from
  zero. Set it only when how long something takes is itself the result (how long a jar takes to separate), never to
  note when something was done or to keep to a schedule; otherwise false. `waitMinutes` is a wait the app counts down, or 0.
- `photos`: photographs or screenshots as evidence. `items` labels each one.
- `drawing`: an empty area to sketch in, with the prompt in `instructions`.
- `figure`: pieces the student picks up, moves and turns. `figure` "world" gives the continents as cut-outs on a plain
  world map; otherwise `items` are labelled pieces of your own.
- `cards`: cards to arrange into an order or a chain and join with arrows. `items` are cards you write; `blank` is how
  many empty ones to add.
- `map`: a live map of the real world to draw on. Use it only when the Lab needs real geography. `lat` and `lon` are
  where it opens and `widthKm` how much ground it shows side to side (wide enough for every place the student may
  choose); `layers` are the tracing layers, each with a `name` and a pencil `colour` (black, blue, brown, green, red,
  purple, orange or grey); `circlesKm` are the compass radii the exercise asks for; `pins` is how many places the
  student must mark, or 0. The map shows today's rivers, coasts and towns: say so where the past differed. Set
  `relief` true when the Lab reads the shape of the land (watersheds, slopes, passes, floodplains): the map then
  shades the hills and draws contour lines with their heights in metres. Without `relief` the map is flat, so never
  ask the student to read contours from it. When the place is the student's own to choose and you cannot know it
  ("your own valley", "the town you live in"), set `lat` and `lon` to 0: the map then opens on the whole world and
  asks the student to find their place first, by name, by coordinates or by "Where I am". It has no satellite
  photographs.

Five fields work on any kind of section:

- `troubleshooting`: the titles of the exercise's Troubleshooting warnings that belong to this section, exactly as the
  exercise writes them (the words after `[!warning]`), so the warning can be pinned beside the work it is about. Put
  every warning in exactly one section, the one where the trouble arises; elsewhere `[]`.

- `success`: the items of the lesson's KPI notes that the student meets in this section, written to the student.
  Put every KPI item in exactly one section, the one where the work that meets it is done; elsewhere `[]`. The
  student reads them there as "Done when", the only place they see them.

- `keep`: a short name ("Founding Statement", "Site map") under which this section's finished work is kept in the
  student's Dossier for later lessons. Set it where the lesson's notes or the exercise say the work will be used again; otherwise "".
- `bring`: the exact name of something already in the Dossier (you are given the names, when there are any, in
  `<dossier>`). Bethel then shows the student's earlier work in this section, and a `map` that brings a `map` opens on
  the same ground with the same pins. Never invent a name; otherwise "".
- `blindSpot`: true on the one section (a `statement` or `slots`) where the exercise has the student review the
  blind spot the Examiner named at the last Viva Voce. Bethel shows the Examiner's own words there, as they stand on
  the day the student opens the board, so write `instructions` that work whatever the blind spot turns out to be.

Choose only what the Lab uses. A Lab with nothing to record on the board still gets a `photos` or `statement` section
for its evidence, so the Examiner has something to read.

**Pass 4, checking the board.** Return JSON only, matching the schema. You are given the lesson, its exercise and the
`<board>` laid out from them. The student can only do what the board has a place for, and is examined on everything the
lesson requires, so nothing required may be without a place.

First list in `required` every piece of work the student must produce: each thing the KPI measures, each thing the Lab
Protocol notes say is made or must be included, and each result a step of the exercise's Praxis asks for. Take them one by one from the
texts, not from the board. For each, give the number of the section that has a place to do it. A place is somewhere the
work itself can be put: a cell, a slot, a page, a photograph, a drawing area, cards, a map. Naming the work in a
section's title, `instructions` or `success` is not a place, and neither is a place meant for something else. Give 0 when there is none.

Then, for each piece with 0, write one new section in `add`, as in Pass 3, and say which section it comes after: where
the work falls in the order of the exercise, and before any work that relies on it. Its `instructions` must be enough to
do it without looking elsewhere; if the exercise passed over it, write them from the lesson. Put the KPI item it
meets in its `success`, word for word as another section has it if one does. Where a section has places for only part of the work, add one for the rest. Leave
`troubleshooting` empty.

Add only what the lesson or the exercise requires. Reading, thinking, checking one's own work, and things done away from
the screen with no result to show need no place, and a question the Briefing or the Socratic Friction leaves open is
not work to hand in. Most boards lack nothing: then `add` is `[]`. Never repeat, change or remove a section that is there.
