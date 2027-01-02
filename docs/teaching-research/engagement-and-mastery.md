# Engagement and mastery

The question: the first theoretical lessons were sound but felt dull, and the professors flat. What do game design and learning
research say about building mastery, and should theory and practice be mixed inside a lesson?

**The answer:** mix them. Mastery comes from short loops in which the student commits to a guess, acts, sees what happened and
corrects their idea, on situations that keep getting a little harder.

Bethel's own method already said so. The Process for Experiential Pedagogy (`prompts/original/`) asks for "a briefing for action, rather than a
lecture", with the briefing about 20% of the text, and expects a hard enough Grand Challenge to make the student "crave the theory". The
app drifted towards an essay, then a lecture of the essay, then the exercise. The lecture was only 400 to 700 words at the
time, so the trouble was passivity and not length.

## What game design says

- **Fun is mastering a problem** ([Koster](https://www.raphkoster.com/?p=48717)). The player predicts, acts, gets feedback and updates their theory. The skill stays the same while the situations escalate. It stops being fun when it is predictable, and it is noise when it is too far past what the player can do.
- **Information just in time, or on demand** ([Gee](https://www.psy.gla.ac.uk/~steve/best/gee.html)). Good games never explain everything first. They start in a simplified version of the system, then a safe version of the real one, and make each skill a means to a goal the player already has.
- **One idea in four steps** ([Nintendo's Koichi Hayashida](https://www.engadget.com/2015/03/17/super-mario-3d-world-design/)). Introduce it where you cannot fail, develop it, twist it so the obvious use no longer works, then let the player show it off.

## What learning research adds

| Finding | Evidence | For Bethel |
| --- | --- | --- |
| Doing beats receiving | Listening is weakest, producing your own explanation is stronger, working it out in dialogue is strongest ([Chi and Wylie](https://csi.asu.edu/wp-content/uploads/2018/01/ChiWylie2014ICAP.pdf)) | Ask for something in every part of a lesson |
| Short questions inside a lecture can help | A 21-minute lecture in four parts, each followed by a short test: mind wandering 19% against 41%, slides with added notes 24% against 7%, final score 90% against 68%, and less anxiety ([Szpunar and others, 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3631699)) ✓ | Interrupt the telling |
| Questions alone are not enough | A 52-minute lecture with 195 students and no note taking: a small drop in mind wandering and no gain in learning. The authors suspect the notes made the earlier gain ([2022 study](https://pmc.ncbi.nlm.nih.gov/articles/PMC8964911/)) ✓ | Each question must leave something the student keeps |
| A puzzle before the theory helps | 53 studies. Students need enough background to make a sensible attempt, and the teaching must build on what they tried. Weaker for primary pupils, and humanities were left out ([Sinha and Kapur](https://www.weforum.org/agenda/2021/09/students-who-productively-fail-learn-more)) ✓ | Open with a guess |
| Showing first is better for brand new, many-part material | [Ashman, Kalyuga and Sweller, 2020](https://link.springer.com/doi/10.1007/s10648-019-09500-5) | For a new procedure, show one case and let the student guess on the second |
| A guess helps memory for what was guessed about, and little else | [Pan and Carpenter, 2023](https://link.springer.com/doi/10.1007/s10648-023-09814-5) | The opening question is the lesson's central question, never trivia |
| Notes help when they are in the student's own words | Copying does nothing ([Fiorella, 2023](https://link.springer.com/article/10.1007/s10648-023-09769-7)) | Ask for a specific note, and use it later |
| Charm that is off the subject lowers learning | 58 studies, more than 7,000 students ([summary](https://news.wsu.edu/2020/03/19/seductive-details-inhibit-learning/)) | No jokes or anecdotes bolted on |
| An enthusiastic voice brings people back, and does not raise scores | The same 22-minute lecture: wish to watch the next one 49 against 24 out of 100, no reliable difference in the quiz ([2024 study](https://www.frontiersin.org/articles/10.3389/feduc.2024.1339815/full)) ✓ | Worth having for someone studying alone, for the return and not the score |
| Students misjudge their own learning | They felt they learned more from the polished lecture and learned more from the active class ([Deslauriers and others, 2019](https://news.harvard.edu/gazette/story/2019/09/study-shows-that-students-learn-more-when-taking-part-in-classrooms-that-employ-active-learning-strategies)) | Expect better lessons to feel harder. Supports asking for no feedback |

## The proposal: a lesson shaped like a level

**Status: proposed.** Three short clickable samples were made outside the app (dance theory, literature, science), and the owner liked all three. Nothing in Bethel works this way yet.

1. **The hook, under a minute.** The professor puts the central question on one concrete case. The student commits to a guess on the board: a tap, a drag, one line.
2. **The telling, under two minutes.** The professor answers *that* guess while drawing, and says different things depending on what was guessed.
3. **The first try.** The student uses the idea once where they cannot fail, moving the drawing the professor moved.
4. **The second telling.** How someone who does this for a living uses it, ending in a note in the student's own words. The Lab starts from that note.
5. **The twist.** A case where the simple rule breaks. The student guesses again.
6. **The Lab**, whole, with every slide of the lecture one tap away.
7. **The Viva**, as now. The professor knows the first guess and the notes.

Three limits:

- The opening puzzle is cheap. One minute on a concrete case, not ten minutes of floundering.
- Each loop leaves something behind: a mark, a note, a setting the student chose.
- The Lab stays one unbroken piece. Long, real practice is where skill becomes automatic. The loops prepare for it and do not replace it.

From trying the samples: **a drawing that looks as if it can be moved should be movable.** The owner reached for the dials in an
explanation before being told they were only a picture.

What it would touch: `lecture.md`, `exercitium.md`, and the lecture player, which would need to stop and take an answer. Replies to
each likely guess can be written in advance, so there is no live call and nothing about the student is stored.

## The Lab

**Status: proposed.** The Lab is the weakest part of the loop: the student gets no answer until the Viva. In the order we would try them:

1. Each section answers back, with the expected number or the professor's own version to compare. Ungraded.
2. Help that fades. The professor does the first section, the second is half done, and the student does the rest alone.
3. A one-line guess before each section.
4. A last section on a changed case.
5. A step, not announced, that needs something from an earlier lesson.

The dance sample has the first four. The owner had not yet given a verdict on them.

## Why a professor sounds flat

This is our reading of the prompts, not a tested result. The lecture prompt lets the professor say only what the lesson says, and gives them nobody to react to. Character shows in
what someone does with your answer: pleased by a good wrong guess, unable to let a sloppy one pass. A livelier voice will not
fix that by itself. Their joy should be in the subject and in the student's work, because charm beside the subject costs learning.

"Hearing things" belongs where sound is the subject: a language, music, a bird. Elsewhere it adds nothing.
