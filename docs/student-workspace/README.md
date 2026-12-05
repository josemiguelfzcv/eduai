# The student's workspace, from the Maya Rivera demonstration

On 5 December 2026 the founder approved a demonstration of the student's side of Lyceo: one HTML file that shows a
simulated student, Maya Rivera, with five courses. That file is a compiled copy of this application with a
simulated server inside it. This page records what of it has been brought into the application itself, block by
block, and for each block what is real, what is only a demonstration, and what is not there yet.

The demonstration file is a reference. It is not served, linked or embedded by the application.

## Block 1. My Academy and the way around a course

| | |
| --- | --- |
| Real | My Academy (`/dashboard`) draws the open account: its courses, the lecture it left unfinished and how far it was read, the first three steps of its plan, its deadlines and its last activity. An account with no lecture to resume is told what to add. Each course has an emblem and a colour read from its code and name, the same in the sidebar, on its card and beside its steps. A course's tree is the **Knowledge Tree**, at `/courses/<id>/knowledge-tree`, under that name in the sidebar, the search, the breadcrumbs and its own title. |
| Chosen here, not data | The pictures. A course of history, physics, mathematics, art or computing is shown over its subject's picture (`public/images/lyceo/academy/`); any other course keeps the cover it already had. A mechanics lecture to resume is shown over the ball on a track. |
| Kept | `/courses/<id>/knowledge-map`, the tree's old address, answers with a redirect (HTTP 307, set in `next.config.ts`) to the new one, and carries its query along. The search still finds the tree by its two older names. |
| Not there yet | The two entries the demonstration's sidebar adds, Group Study and Note taking, come with their own blocks. |

Where it is:

| What | Where |
| --- | --- |
| The board and its layout | `app/components/academy/MyAcademyBoard.tsx`, `academy.css` |
| A course's subject, emblem and colour | `app/components/shell/glyph.tsx` (`courseSubject`, `SUBJECT_COLORS`, `CourseGlyph`) |
| A course's cover and the picture behind the lecture to resume | `courseCover` and `resumeArt`, in `MyAcademyBoard.tsx` |
| The course's five parts | `app/components/shell/course-navigation.ts` |
| The redirect | `next.config.ts` |

Decisions taken while bringing it in:

- **The subject is read from the course's code first**, then from its name. "HIST 110, A History of Mathematics" is
  history. A course whose code and name name no known subject is "other" and keeps the green emblem.
- **The pictures came out of the demonstration file at the size they have there** (236 by 134 pixels for the covers,
  382 by 221 for the track). They are sharp at the size the board shows them on a laptop and soft on a large
  display. Larger originals, if they exist, were not delivered.
- **Nothing blurs the page under the top bar.** The bar's band and its buttons are solid, and the bar learns that
  the page has scrolled from the browser (an `IntersectionObserver` on a mark at the page's top) instead of a
  listener that runs on every scroll. This is what the demonstration does, and it keeps the board scrolling evenly
  with its pictures loaded.
- **On a short window the board is drawn a size smaller** (`zoom` 0.93 under 930 pixels of height, 0.855 under 820,
  from 1100 pixels of width), so that both rows of cards and the covers are in sight on a 13 or 14 inch laptop.
- **A long step no longer pushes its "Recommended" tag out of the card** on a narrow window: the title is cut short
  instead. In the demonstration file the tag is cut at 1024 pixels of width.

What was checked, and how:

- In this application, signed in as a stand-in student whose answers from the server were the demonstration's own
  (recorded from the file): the board at 1512 by 870 and 1024 by 768 against the demonstration's, element by element;
  the old address in a browser and with a plain request; frame times while scrolling the board with every picture
  loaded (software rendering: 60 frames a second, as in the demonstration).
- Not checked from here: the board with a real account's data, and how it scrolls on real hardware.

## Block 4. Figures in lessons and the gallery of figures

| | |
| --- | --- |
| Real | **The 3D catalog**: 140 models, twenty for each of History, Mathematics, Physics, Computer Science, Chemistry, Art and Statistics. Each is a fixed, illustrative case with three steps and one sentence a step; the student turns it, zooms and steps through it. It is a kind of figure like the others (`atlas_3d`), so a lesson's block that names a model is checked, drawn, described in words for Ask Lyceo and for a reader who cannot see it, and given a height before it arrives. **Five labs**, hand-built interactive figures with their own controls and readings: energy on a track, one drop on three worlds, gravity along an orbit, the same ten commuters, and when bond dipoles cancel. **The gallery** (`/figure-gallery`), where each lab and every model can be opened and used. |
| Connected to generation | With `LYCEO_FIGURES` on, the planner is offered the catalog in one line, and a section the plan gives a model is told which models there are, by subject. The section names a model; it can set no parameter and write no drawing. A name that is not in the catalog is not a figure: the explanation is kept and a quiet line stands where the figure would have been. |
| Not connected to generation | The labs. A lesson shows one only where its text was written by hand with a block that names it (`{"type":"lab","v":1,"model":"planet-orbit"}`). |
| Unchanged | `LYCEO_FIGURES` is off unless set, and with it off every request Lyceo builds is byte for byte what it was (the hashes in `tests/fixtures/prompts-before-figures.json` still hold). No lesson already written is touched. |
| Not there yet | A lesson generated by a model with a catalog figure in it. That takes a paid call and was not made: what is tested is the whole path with a canned answer in the model's place. |

Where it is:

| What | Where |
| --- | --- |
| The catalog's models, by subject | `app/lib/figures/atlas/` (`scene.ts` is what a model draws with; one file a subject) |
| The catalog as a kind of figure | `app/lib/figures/atlas3d.ts`, one line in `registry.ts` |
| The catalog's drawing | `app/components/figures/Atlas3d.tsx`, `atlas.css` |
| The labs | `app/lib/figures/labs.ts` (the list, and reading a block), `app/components/figures/labs/` |
| The track lab's page | `public/figures/labs/energy-track.html`, shown in a frame by `labs/SmoothTrack.tsx` |
| The gallery | `app/figure-gallery/page.tsx`, `app/components/figures/FigureLibrary.tsx` |

What can really be opened and used, counted in a browser on 5 December 2026: all 140 catalog models (each chosen in
the gallery and drawn), and the five labs (each opened; steps, arrow keys, dragging, play and pause, the selects and
the reset used).

Decisions taken while bringing it in:

- **The models and the labs were recovered from the demonstration's compiled file**, because their source was not
  delivered. The catalog was checked against the original mark for mark: for each of the 140 models at each of its
  three steps, the faces, lines, balls and labels the TypeScript draws are the ones the compiled code draws
  (19,832 marks compared). Names the compiler had shortened were given back by hand for everything shared (the
  scene, the helpers, the components and their state); inside a model's own drawing function the short local names
  remain. If the source turns up, it should replace these files.
- **A model states no number of its own to a lesson.** Its case is fixed, so there is nothing for a section to copy
  wrongly: the check that compares a section's numbers with its figure has nothing to compare for this kind.
- **The track lab is a page of its own in a frame**, as it was built. It asks nothing of any other address and
  touches nothing outside itself (tests hold it to that). It was moved out of the application's script into
  `public/`, so a lesson without it does not download it.
- **A lab is named `lab` in a block.** The demonstration called it `maya_lab`; both read.
- **The gallery opens where the development galleries do** (a developer's machine, a preview) and answers 404 in
  production, until it is decided whether students should have it. It is inside the student's shell and needs a
  session, like every page there.

Cost, where figures are on: the planner's request grows by one line (about 55 tokens). A section that is given a
catalog model carries the list of models, about 560 tokens; no other section does. A figure costs no call of its own.

## Block 5. Note taking

A student opens a blank page and writes on it, on an iPad with its Pencil or on a computer with a mouse, whether or
not the professor ever shared slides. The note is filed afterwards, or never: its topic, the day of the class and its
course are asked for when the student chooses to give them.

| | |
| --- | --- |
| Real | **A note** started with one press from Note taking (`/notes`, in the main panel's navigation), from a course (`/courses/3/notes`) or from a lecture, which the note then goes with. **Its pages**: a pen in three inks whose line is as wide as the pen pressed, an eraser that takes whole strokes, undo, any number of pages. A finger scrolls and writes nothing. **Organize note**: topic, class date, course or unfiled, and in a course either class notes (optionally linked to one of its lectures) or *a lecture from my notes*, listed with the course's lectures even where the course has none. **One account, any device**: what is written is kept by the account; another device open on the same page shows it within twelve seconds, or at once when it is looked at again. |
| Needs the migration | Everything above is kept in two tables that `supabase/migrations/0011_notes.sql` creates. Until it is applied to the database the app talks to, Note taking opens and says *Note taking isn’t set up on this database yet (migration 0011)*; nothing else in Lyceo changes. Apply it to staging with `npm run db:migrate:staging` (never to production from here). |
| Not there yet | Writing with no connection from the start: a note is started, and its pages first read, from the server. Typed text, pictures, and turning a note's handwriting into a lesson that Lyceo teaches: a lecture from my notes is the student's own pages, opened to read. Deleting a note. |

How it is kept:

- **A note is a file and a list of entries.** The file (`public.notes`) says what the note is and where it belongs.
  The handwriting (`public.note_ink`) is a list that only ever grows: a stroke, the erasing of one stroke, or a new
  page. Filing a note somewhere else changes its file and none of its entries, so its strokes and its pages go with
  it. Nothing a student's device can send removes handwriting: erasing is itself an entry.
- **By the student, for the student.** Both tables are under row-level security: a student reaches their own notes
  and nobody else's, can file a note only in a course, lecture or lesson that is theirs, and only in a lecture of the
  course the note is in. Deleting a course or a lecture leaves the note, unfiled or unlinked. Deleting the account
  deletes its notes.
- **Ids are chosen by the device.** A note and each entry carry an id made where they were written, so a request
  that is sent twice (a lost answer, a second press, a retry after the connection came back) is kept once.
- **Written first, sent second.** A stroke is on the page at once and in the device's storage before anything is
  sent; it is forgotten there only when the server has it. With the server unreachable the status reads *Saved on
  this device · waiting to sync*, the stroke survives a reload, and it is sent when the server answers again.
- **Two devices saving a note's details.** The file has a version: the second save is refused (*This note changed*)
  and nothing is overwritten.

Where it is:

| What | Where |
| --- | --- |
| What a note and an entry are, and what may be kept | `app/lib/notes.ts` |
| The tables, their rules and their policies | `supabase/migrations/0011_notes.sql` |
| The server's part | `app/lib/server/notes.ts`, `app/api/notes/route.ts`, `app/api/notes/[id]/ink/route.ts` |
| The pages | `app/notes/page.tsx`, `app/courses/[id]/notes/page.tsx` |
| The list, the open note, the form | `app/components/notes/NotesView.tsx`, `OrganizeNote.tsx` |
| The pages of a note, the paper, keeping in step | `app/components/notes/Notebook.tsx`, `Paper.tsx`, `useInk.ts` |
| A course's lectures from notes | `app/components/notes/LecturesFromNotes.tsx` |

What was checked, and how (5 December 2026):

- **The database**, on a real Postgres 16 with the project's roles and row-level security
  (`TEST_DATABASE_URL=… npm run test:db`): ownership, the filing rules, ids sent twice, entries that cannot be changed
  or deleted, moving a note with its strokes and pages, what deleting a course, a lecture or the account does, and
  that the migration adds no function and no trigger (`tests/db/notes.test.ts`).
- **The server's part against that database**, as two devices of one student and as another student
  (`tests/db/notes-api.test.ts`): the acceptance case (notes taken on the 15th in a course with nothing in it, filed
  as a lecture, read from the other device), each device seeing what the other wrote, the refused second save, and
  another student reaching none of it. The queries run as the signed-in role, one transaction each, through a small
  stand-in for Supabase's client: **the wire to Supabase itself was not exercised here** and is first checked when
  the migration is applied to staging.
- **The migration**, applied to a fresh local database by the project's own runner
  (`node scripts/db/migrate.mjs --i-am-on-staging --local`), then run again to see it skipped.
- **The pages, in a browser**, in the real application on a developer's machine, with the notes API answered by a
  stand-in that follows the same contract: a tablet-sized screen with a touch screen and pen events, and a laptop,
  signed in as the same account. Thirty-six checks: a finger writes nothing, the pen's pressure and ink are kept,
  pages, filing as a lecture in an empty course, opening it from that course's Lectures on the laptop, each device
  seeing the other's strokes, erasing, a server that stops answering and comes back, moving the note twice, the
  refused save.
- **Not checked**: a physical iPad with an Apple Pencil (pen events were produced by the test, with pressure; palm
  rejection, latency and Safari's own behaviour were not seen), and two real sessions against a real Supabase project.
