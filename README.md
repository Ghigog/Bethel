# Bethel

A study app for a self-directed university. Name a course, say what you want to learn and any books or material you want it built on, and Claude drafts the course and its reading list, and work through each lesson, exercise and Viva Voce with Claude. Everything is kept as plain Markdown, and you can export it whenever you like.

Bethel keeps no books. The books on a course's reading list are the student's own to get hold of. Lessons draw first on the books the syllabus sets, the ones you named among them, and any other book a lesson quotes is listed under the module as that lesson's material. While writing a lesson, Claude may search a few free libraries of public-domain texts (Perseus, Project Gutenberg, Wikisource, CCEL, New Advent, The Latin Library and others, listed in `PUBLIC_DOMAIN_LIBRARIES` in `src/lib/server/claude.ts`) and read a passage, so a quote from an old book is word for word; anything else it puts in its own words and names the book. Courses only come from New course on the shelf. An older vault's `06_Sources` folder is left on disk and in the export, but nothing reads it.

## What's in it

Three campus rooms. There is no menu: everything starts from the Study, and Settings sits in the bottom right corner.

| Room | Resident | What it does |
|---|---|---|
| Study (`/`) | | This quarter's study in one strip (scroll back for what is done, on for what is planned, arrows for the other quarters; a pill opens its course and module below, never the lesson), your stats and rank, a calendar where you set your study days and the time of day you study, the shelf of courses, and your seals. The side bar folds away with the button beside it. Picking a book from the shelf (`/?course=<slug>`) opens the course beside them, and with none picked the module of the next due lesson is open there: its module bar, the Proctor's Statement, and each open module's lessons, with its books listed underneath. The old Porter's Desk, Observatory, Study and Library in one screen (`/study`, `/week` and `/library/...` lead here) |
| Reading Room (`/lesson/...`) | | The lesson's whiteboard, with its exercise laid out on it, fills the screen. The whole lesson can be read beside it from Transcript, and the Viva Voce opens beside it, from the top right, once everything on the board is done. It begins with a lecture: the course's professor explains the Anchor and the Practical Logic aloud in their own words, drawing on the board above the exercise. Each line names the lesson sentences it says and is checked against them. The voice ([Pocket TTS](https://huggingface.co/kyutai/pocket-tts) by Kyutai, CC BY 4.0) is made in the browser, which fetches it once from Hugging Face (about 130 MB for each language). A lesson without a board is read on its own, with its exercise. The module's introduction and Cartographer's Directive, written into its first lesson, show with the module on the course instead |
| Examination Hall (`/viva/...`, `/capstone/...`) | The course's professor | Typed Viva Voce, held on the board as it stands (its text, pictures, photos and maps, so nothing is handed in twice): critique, 3 stress tests, a Socratic probe, verdict. Also the Capstone Defence |

**New course**, at the foot of the shelf, opens on the Study in place of the open course (`/?new=1`; `/new` leads here). Name the course, say what you want to learn, and press Create: its book goes on the shelf at once. The syllabus is drafted on the server, so you can leave; the book's bar shows how far it is, and opening the book shows the course page filling in, with the pieces not written yet greyed out and the model that writes each one named. When it is whole the book becomes the course. A draft that stops (Claude failed, or the server restarted) keeps its book, with what you asked for, to try again or take off the shelf. Drafts are kept in `drafts.json` in the data folder; nothing goes in the vault until the syllabus is finished.

The vault's prompt pipeline (`02_Prompts`) lives in `prompts/` as app-ready versions (ARCHITECTUS, PROTOCOLUS, EXERCITIUM, VIVA VOCE, plus the shared tutor voice). HORARIUM is replaced by a deterministic scheduler that always plans from today, so nothing is ever overdue.

Bethel speaks English or the Spanish of Latin America, chosen in Settings: its own words, and all that Claude writes from then on. The words
of the app are written in the code in English inside `tr("…")`, with their Spanish in `src/lib/i18n/es.ts`; a test fails when one is missing.

## What is rewarded

There are no points. The original vault had none, and the measure there was the Viva Voce verdict.

- **Rank** (Novice to Magister) is earned only by examined work: Vivas passed, modules finished, Capstones defended. Reading, ticking an exercise and drafting a course earn nothing.
- **Standing.** A week is kept when you studied on all but one of your study days. After two unkept weeks in a row the rank is shown as lapsed; one kept week restores it. Nothing earned is ever removed.
- **Seals** name virtues and examined work: Perseverance (a pass after a Re-examine), Stability (your hours kept four weeks in a row), and so on.
- **Stamps and the streak** stay as they were, with one missed day a week forgiven.

The rules are pure functions in `src/lib/game.ts`.

## The closing reflection

Study closes with one quiet question, with no prayer and nothing to earn. After you mark a lesson read or an exercise done the Reading Room asks, "What did you learn today, and where did you fall short?" A line is enough, and it can be left. What you write is kept as `Lesson N - Reflections.md` beside the lesson, and the Examiner reads it at the Viva Voce.

## Reading (lectio)

The References the syllabus gives each module, and any other book its lessons quote, are there for the student's own reference. While a module is open on the course, its books are listed at the foot of the course's coloured sheet; clicking one marks it read, or back to unread. They are the checkboxes already in the syllabus, so ticking one here ticks it in Obsidian too. Nothing plans or examines the reading: there are no reading sessions, no reading page and no Examiner question about it. A lesson not yet read lists the books it draws on under Read first, if you can, leaving out any already ticked read. Newly written lessons have no Scholar's Library section: each section argues in continuous prose, with no labels on the parts of the argument, and the books are quoted beside the claims they support, in `> [!quote] Author, *Title*` callouts, so the exact passage is in the lesson for the student to look up. Lessons written before keep their `## Scholar's Library` at the top. An older vault's `Reading Notes.md` files are left on disk and in the export, but nothing reads them. No books need uploading.

## Lessons are written just ahead of you

Unlocking a module plans all of it, then writes its first lesson. The outline is kept as `Lesson Map.json` beside the lessons, and the rest are written from it one at a time, so that two lessons you haven't passed are always ready: passing Lesson 1 has Lesson 3 written, passing Lesson 2 has Lesson 4. Lessons not written yet show on the course by title, greyed out, and have their hours in the plan. Each one is written with the blind spots still open at that point, and a course you leave part way costs nothing more. The next module opens once every lesson of this one is written. Modules written before this keep the lessons they have.

## Reporting a problem

The flag (beside Settings, under the way out of a lesson or Viva, in the bottom right corner of the board) opens a short form. What is written is kept in `app.db` with the lesson, the page, what was open on it and the errors of the last half hour, and the form shows those errors before anything is sent. Settings > Reported problems lists them, to read and mark as dealt with. Reports stay on the server, are part of the export, and are never put in a prompt: they do not change how a course is taught.

## Pausing a course

Any number of courses can be open, and the plan shares your hours between them. A paused course is kept whole, leaves the plan, and can be reopened. To pause or reopen, hover a course's icon, title or subtitle in the open course (or the course on the shelf) and click the book: it closes when the course is paused and opens again when it is reopened. Nothing is ever deleted, and starting a course earns nothing.

## Finishing the work

- **A module ends in its Grand Challenge.** As in the vault, the last lesson of a module is the Challenge the syllabus sets. Its Viva Voce is shown that Challenge and judges the work against it.
- **A course ends in a Capstone Defence.** When every module is finished the Capstone opens (`/capstone/<course>`), with time for it in the plan. The Examiner has the Capstone, every module's Challenge and every blind spot still open. The note is saved as `Capstone - Viva Voce.md` in the course folder.
- **Graduate, Professor and Magister come only from a defended Capstone.** A Re-examine loses nothing.

## Professors

Every course has a professor of its own: a name, a manner of speaking, a face (eyes, a nose, a mouth and a hat) and a voice. Claude appoints them once, from the syllabus, when the course is drafted; an older course gets one from "Meet your professor" on its page, or when its next lecture is written. They are kept in the course's folder as `Professor.json`. They give the lectures and examine the student. The standard for a pass is the same whoever examines; "the Examiner" below is whichever professor it is. Someone else can be asked for until the first lecture in the professor's own words has been written.

## What the Examiner remembers, and rest

- **Blind spots carry forward.** Each Viva Voce is shown the blind spots still open from earlier Vivas in the course, read from the notes in the vault, and tests them where the lesson touches one. When a later Viva shows one resolved, the note says so and the Conversion seal is given.
- **Faults are tested again.** What a Viva marks red on the board, a missed KPI included, and the answers that did not convince are shown to the professor in later Vivas of the course until one shows them put right. They set what is asked and what to review, never how lessons are written.
- **The student is not asked for feedback.** The Viva ends on the verdict and what to review. How long a lesson took is never self-reported, and a wish about the teaching never reaches the prompts.
- **Time is measured, never asked for.** While you work, the page counts active time on each slide of the lecture, each section of the board and each Viva question. After five minutes with no sign of you the quiet is thrown away, and so is time asleep or with no connection. The times, by kind of question and lesson by lesson, are at `/times` (Settings, Times). Once three lessons of a course have been measured from start to pass, the middle ratio of the last five sets the hours shown and the room in the plan for its other lessons. Work away from the screen can't be seen, so a lesson with a checklist, trials, photographs or a wait (or with no board) can lengthen the plan but never shorten it. It is plain arithmetic (`src/lib/times.ts`): Claude is never told, and it never changes how a course is taught.
- **Recovery Periods are kept.** The plan reads each lesson's Recovery Period and does not start the next lesson in that course until it has passed; the hours go to your other courses, and rest days show in the quarter's strip on the Study screen. The plan also sets a Viva for the day after its exercise. Both are only the plan's advice: once the board is complete you may sit the Viva at once.

Everything Claude writes is stored as Markdown in the same shape as an Obsidian study vault, so an export opens cleanly in Obsidian.

## Why it teaches the way it does

[docs/teaching-research](docs/teaching-research/README.md) keeps the research behind the lessons: what the studies say, what has been built from it, what is only proposed, and the limits set for later work. Read it before changing the prompts, the lecture, the board or the Viva Voce.

## Run it locally

```bash
npm install
cp .env.example .env.local              # optional: APP_PASSWORD, BETHEL_ANTHROPIC_API_KEY
npm run dev                      # http://localhost:3000
```

The app talks to Claude with an **API key** (from console.anthropic.com; API billing is separate from a Claude.ai plan). Paste it in Settings or onboarding, which tests it with a one-token request, or set `BETHEL_ANTHROPIC_API_KEY` on the server. API mode always talks to api.anthropic.com, whatever `ANTHROPIC_BASE_URL` your shell has for other tools.

When the app runs on your own computer you can switch to **Claude Code on this computer** instead: every call goes through the signed-in `claude` CLI (`claude -p`, no tools), using your Claude plan. The child process never sees your shell's `ANTHROPIC_*` variables. To sign it in with a particular plan, or on a server where you can't open its sign-in page, run `claude setup-token` anywhere and paste the token in Settings; it takes the place of the sign-in Claude Code already has there. Set `CLAUDE_BIN` if `claude` isn't on the PATH. Without Claude you can still read everything and track progress.

### Which Claude does what

Each step has its own model, set in `src/lib/server/models.ts` and used whichever way Bethel reaches Claude:

| Step | Model |
| --- | --- |
| Drafting a course (the syllabus) | Opus |
| Planning a module: its lessons, and the brief each is written from | Opus |
| Writing a lesson, and then its exercise | Sonnet |
| Writing a module's last lesson, its Grand Challenge, and its exercise | Opus |
| Laying out each whiteboard, from the exercise | Sonnet |
| Planning each lesson's lecture: what the teacher says and draws | Opus |
| The Viva Voce and the Capstone Defence | Opus |

## Data

- `DATA_DIR` (default `./data`) holds `vault/` (your Markdown, sources in `06_Sources/`, Viva evidence in `07_Evidence/`) and `app.db` (SQLite: settings, study events, open Viva sessions).
- Back up `DATA_DIR` and you have everything. The **Export vault (.zip)** button in Settings does this from the browser: the vault as `University/`, and a copy of `app.db` (your progress, with the API key taken out) as `Bethel data/app.db`.

## Checks

```bash
npm test          # vitest: markdown, frontmatter, syllabus, scheduler, game rules, import/export
npm run typecheck
npm run build
```

## Deploying (not done yet)

Target: the existing Lightsail instance behind Caddy. Nothing has been deployed. Sketch for when we do it together:

1. `npm ci && npm run build`, then copy `.next/standalone`, `.next/static` (to `.next/standalone/.next/static`) `public` (to `.next/standalone/public`) and `prompts` (to `.next/standalone/prompts`).
2. Run `node server.js` from the standalone folder with `PORT`, `DATA_DIR`, `APP_PASSWORD`, `SESSION_SECRET` set, under systemd or pm2 (check which the instance already uses).
3. Caddy: `university.example.com { reverse_proxy localhost:3000 }`. Caddy handles HTTPS. Streaming responses work as is.

## Desktop and Android apps

`shells/` holds two thin apps that open the hosted Bethel in a window of their own. Your data stays on the server, so the Mac, Windows and Android apps all show the same courses and progress.

- `shells/desktop`: Electron. Remembers its window size, opens outside links in your browser, and shows a "try again" page when the server can't be reached.
- `shells/android`: Capacitor. The native project is generated in CI, not kept in the repo.

Both open https://bethel.52.200.209.60.sslip.io (set in `shells/shell.config.json`), or the `BETHEL_URL` repository variable if one is set. GitHub Actions (`.github/workflows/apps.yml`) builds the `.dmg`, `.exe` and `.apk` on every change to `shells/`, and a tag like `v0.1.0` publishes them on a Release.

For an APK that can update in place, add an `ANDROID_KEYSTORE_B64` secret (base64 of a keystore with alias `bethel`) and `ANDROID_KEYSTORE_PASSWORD`. Without them the workflow builds a debug APK, which needs uninstalling before each update.

The app IDs (`app.benedictinebethel.desktop`, `app.benedictinebethel`) keep the app's old name on purpose: changing them would make phones and computers treat Bethel as a different app, installed beside the old one, with an Android update refusing to install over it.

The Mac app is unsigned. The first time, open it with right-click > Open, or run `xattr -cr "/Applications/Bethel.app"`.

## Deploying

The live app is on the Lightsail server at https://bethel.52.200.209.60.sslip.io, run by `bethel.service` from `/opt/bethel/app`, with data and settings in `/opt/bethel/shared`. Caddy serves it from `/etc/caddy/bethel.caddy`.

Deploying is manual: on GitHub, open Actions > Deploy to Lightsail > Run workflow (`.github/workflows/deploy.yml`). It runs the type check and tests, builds the app, copies it to the server and switches it on with `deploy/activate.sh`. Each version goes in `/opt/bethel/releases/`, and if a new one doesn't answer within a minute the server goes back to the previous one. It never builds on the server, which is short on memory. Checks alone run on every push and pull request (`.github/workflows/ci.yml`).

It needs the repository secrets `DEPLOY_HOST` (the server's IP) and `DEPLOY_SSH_KEY` (a private key allowed to SSH in as `ubuntu`).
