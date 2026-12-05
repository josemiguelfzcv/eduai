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

## Block 2. Progress, Exam Readiness and the Knowledge Tree

These were already in the application when this work began: the other conversation's local work, committed here as
it was found. Global Progress with its charts, Study Plan, and Exam Readiness (an exam chosen or added, its topics
arranged, what is confirmed and what to practise next) read the open account's own courses, deadlines and answers.
The Knowledge Tree is the approved tree, with a limb a lecture, each skill's state, and the list beside it.

What this work added to them: the tree's name and address, and the redirect from its old one (Block 1); and checking
them. In the showcase each of these pages was compared with the demonstration element by element and found the
same, and Exam Readiness was used: opened from the main panel, another exam chosen, its topics rearranged (one
added that has no course material yet), an exam added and still there on coming back.

The tree's two settings are on by default on the local development server and off elsewhere unless set:
`LYCEO_KNOWLEDGE_TREE` (the tree, in place of the list alone) and `LYCEO_TREE_CINEMATIC` (the tree on the approved
pictures). With both on, as on a developer's machine, a course's Knowledge Tree opens on the pictures.

## Block 3. Learning Archetype: the four families and The Builders

| | |
| --- | --- |
| Real | **Three families' portraits** on their cards in The Four Families (Explorers, Reflectors, Sprinters). **The Builders as approved**: a stage that turns from Lyceo's green to a slate blue with an arcade drawn in fine gold line behind it, soft glints at the statue's end of the stage, a plate over each of its three archetypes (the Architect's compass, the Climber on the rock, the Engineer's wheel and pinion), tiles that stand still under the pointer with their lower edges in line, and a page that fits a desktop screen. The stage's size and the statue's place are the ones already approved: neither was touched. |
| A catalogue, as before | These pages say what a family or an archetype is. For an account they mark nothing as the student's: there is still no rule that assigns an archetype. In the showcase they show the simulated student's, labelled as an illustration. |
| Not there yet | Artwork of their own for the other three families' pages and for nine archetypes, which keep the catalogue's emblems and medals. |

Where it is:

| What | Where |
| --- | --- |
| The elevation, the glints, the plates, the fit | `app/components/identity/Builders.tsx` |
| Their styles | the last part of `app/components/identity/identity.css` |
| The portraits and the plates' pictures | `public/images/lyceo/identity/families/`, `public/images/lyceo/identity/builders/` |

Decisions taken while bringing it in:

- **The pictures are the demonstration's own files.** The three portraits (900 × 900) and the five pictures the
  plates are made of (273 × 175) were taken out of the approved file as they were. Nothing was drawn, generated or
  retouched.
- **The page is fitted, but never below a readable size.** Where the Builders' page would scroll on a desktop
  screen, what is under the stage is drawn smaller until it fits, as in the demonstration. Here it is never drawn
  smaller than 80%: on a shorter screen (1366 × 768, say) the page is left at full size and scrolls. The
  demonstration went on shrinking as far as it took; an earlier instruction stands against that (*do not force a
  no-scroll layout by shrinking everything*). At 1440 × 900 and 1512 × 870 the page fits at 85% and 83%.
- **The glints are decoration.** They are hidden from a screen reader, and not drawn at all for someone who asked
  their device for less motion, or where the section is kept calm.
- **The trail keeps My Archetype.** The demonstration's family and archetype pages began their trail at The Four
  Families; the application's still begin at My Archetype, as its Four Families page does in both.
- **The temple at the foot of the sidebar** was already gone from the application when this work began. It is
  still drawn in the development gallery (`/dev/identity`), which reproduces the original mockup.

Checked in a browser (5 December 2026): the four pages (The Four Families, The Builders, an archetype, another
family) against the demonstration, element by element, the same but for the trail; the Builders' page at six
window sizes (fits from 1440 × 900 up, scrolls at full size below, the three tiles' lower edges on one line in
all of them, no sideways overflow); and the same pages as an account with no result.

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
- **The gallery opens where the development galleries do** (a developer's machine, a preview) and is closed in
  production, until it is decided whether students should have it: there its address shows the page that says
  nothing was found, and draws no figure. Its HTTP status there is 200, not 404, because a page inside the
  student's shell is drawn after the shell has been sent; it tells search engines not to index it. It is inside the
  student's shell and needs a session, like every page there.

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

## Block 6. Group Study

| | |
| --- | --- |
| Real | **Group Study in the main panel** (after Exam Readiness), in the search, in the trail, and on a course's page; **its gallery** of four ways to study together, each a page of its own inside the application: Whiteboard Relay, Open Table, Guided Session, Parallel Challenge. |
| Simulated | **Every partner.** Ana and Luis are not people: the Relay's three turns are written out in advance (Play, or Next and Previous), the Open Table opens with two sample notes, and in Parallel Challenge their boards are computed. Each round says so itself, and an account is told above every round: *Preview. This is a practice round with two simulated partners.* What is real in a round is the student's own part: the three levels of Parallel Challenge, its two hints a level, its points, a different board each round; the notes pinned to the Open Table (kept for the tab). |
| Not there yet | **A session between classmates.** Nothing is shared between two accounts: no session to join, no turn that comes from another participant, no answer of a partner's that a person wrote. It was not built, so there was nothing to verify from two accounts, and nothing here is to be called collaboration. |
| Shown where | On the local development server, and elsewhere only where `LYCEO_GROUP_STUDY` is set to `on` (the server tells the navigation, as it does for the Knowledge Tree). Where it is not shown its pages answer *not found*. |

Decisions taken while bringing it in:

- **The rounds are the demonstration's own code**, kept as it was written (`public/widgets/group-study.js`): plain
  DOM, two custom elements, each drawn in its own shadow root. It was read in full before being served. It asks
  nothing of the network, and keeps two things in the browser: the Open Table's notes and the Relay's language.
  If its source turns up, it replaces this file.
- **No pictures were available for the four ways.** The approved demonstration draws each card's scene in CSS; so
  does this. If painted pictures exist elsewhere, they were not in what was delivered.
- **The student at the table is called by their own first name**, where the demonstration always wrote Maya.

Where it is: `app/group-study/`, `app/components/group/`, `app/lib/group-study.ts`, `app/lib/server/group-study.ts`,
`public/widgets/group-study.js`.

Checked in a browser (5 December 2026), in the showcase: each of the five pages drawn exactly as in the
demonstration (their markup compared); a card opening its page without loading the application again; Parallel
Challenge's levels, hints, a wrong and a right answer, points, the three boards compared, the next round; the Open
Table's note kept across a reload; the Relay by Next and Previous, by Play to the end, in English and in Spanish.
As an account: the notice above the rounds with the setting on, and *not found* with it off.

## Block 7. Professors: class activities

| | |
| --- | --- |
| Real | **The classroom demonstration as a page of Lyceo Professors** (`/professors/classroom`): a professor plans an activity for a class (objective, format, class time, tutor support, sources, a note), previews it, publishes it; a student takes part (a first vote, an evidence lab, a revised answer with its reason, a hint where the professor allowed one); the professor reads Class insights and assigns a follow-up. It is reached from the Professors workspace (*Class activity demo*), from Group Study's Guided Session, and from the showcase's strip (*Lyceo Professors*, *Class activities*). |
| Simulated | **Both roles are played in one browser.** There is no professor's account and no student's: what is planned, published and answered is kept in that browser's storage, and the rest of the class in Class insights is *illustrative classmates*, added only when asked for. Every screen carries *Local classroom demo*. |
| Not there yet | Publishing an activity to a real course, a student's account receiving it, and insights from real answers. That needs professors' accounts, which do not exist: the Professors and Business entrances are still previews, and say so. |
| Unchanged | The Professors and Business workspaces, their plain green sidebars and the landing's Log in menu (Students with Google, Professors, Business) are as they were delivered earlier, and the tests that hold them still pass. The demonstration file has nothing of Business in it, and no other material for it was given, so nothing of Business changed. |

The classroom demonstration is the demonstration's own code too (`public/workspaces/professors/classroom.js`), read
in full before being served and held to the workspaces' rules (`tests/workspaces.test.ts`): it asks nothing of the
network, runs no code it did not ship, and keeps one entry of its own in the browser's storage.

Checked in a browser (5 December 2026): opened from Guided Session; the planner; publishing; the student's side
showing the published activity; Class insights; what it keeps; its way out leading back to where it was opened
from. One browser played both roles: this is not a test with a professor's account and a student's.

## Maya inside the application: the showcase

The demonstration's simulated student now lives in the application itself. Opening **`/demo/maya`** turns the
showcase on for that browser tab and opens My Academy as Maya Rivera, with her five courses. Every page under it is
the application's own page: the same components, routes and styles an account sees. What differs is where the
answers come from.

| | |
| --- | --- |
| Simulated | **The student and everything she has**: five courses, fifteen written lectures with their figures, an assignment and a reading per course, eight weeks of practice, deadlines, seven handwritten notes, and an illustrative learning identity (The Architect). All of it is text written by hand for the showcase (`app/lib/showcase/courses.ts`). **Her percentages, her classmates and her archetype are illustrations**: no rule of Lyceo's produced them. The Learning Identity pages say so themselves (*Illustrative profile*, *Demo data*, *Illustrative example*), and the section's own mount for a signed-in student is untouched: it still gives an account an identity with no result. **Ask Lyceo** answers with the lecture's own worked example; no model is called. **A Quick Check** asks each skill's hand-written question, and one answer never confirms a skill. |
| Real | The pages. Nothing was rebuilt for the showcase: it answers the addresses the application already asks (`/api/academy`, `/api/lectures/…`, `/api/sessions/…`, `/api/notes/…`), with the shapes the real routes answer. |
| Refused | What only an account can do. Adding material sends a file to Lyceo, so its page is replaced by one that says so. Generating a lesson, connecting a calendar and deleting the account are refused with a sentence: *This action is outside Maya’s offline demonstration.* |

What keeps a made-up student from passing for an account:

- **A strip over every page**: *Maya Rivera / Simulated student*, links to the figure gallery and to the classroom
  demonstration, the day, **Reset demo** and **Leave demo**.
- **Nothing is sent.** While the showcase is on, Supabase's client is not created and every request the application
  makes to its own API is answered in the browser (`apiFetch` in `app/lib/supabase.ts`). A test lists every use of
  `fetch` in what the browser runs, so a new one cannot go around it unnoticed.
- **Nothing is written to an account.** What a visitor does as Maya is kept in their own browser, under names of its
  own: the tab's storage for practice, progress and exams (`lyceo.student-showcase.v1`), the device's for the notes
  they write. Reset removes exactly those. A visitor's own Lyceo session is neither read nor signed out.
- **It is the tab's.** The switch is in the tab's storage: closing the tab ends it, and another tab is not in it.
- **It exists on a developer's machine only.** In a production build `/demo/maya` answers 404 and the switch is
  ignored; no setting turns it on. Offering it on the public site is a decision still to be taken: it would need a
  setting the browser can read, and Lyceo deliberately exposes only two of those (`tests/security.test.ts`).
- **A real account is untouched by any of this**: it shows its own courses and its own progress, including empty
  states, exactly as before.

Where it is:

| What | Where |
| --- | --- |
| The switch, and the simulated student's name | `app/lib/showcase/mode.ts` |
| What stands in for Supabase and for the API in the browser | `app/lib/showcase/client.ts` |
| Everything the API would answer for her | `app/lib/showcase/server.ts` (loaded only once the showcase is on) |
| Her courses and lessons, and her notes' handwriting | `app/lib/showcase/courses.ts`, `handwriting.ts` |
| The way in | `app/demo/maya/` |
| The strip, and the page that stands in for adding material | `app/components/showcase/` |

How it was checked against the approved demonstration (5 December 2026):

- **The server's code, side by side with the demonstration's.** The demonstration's own server code, recovered from
  its compiled file, and this one were given the same 278 requests in the same order: every page's opening answers, a
  Quick Check with a hint, practice paused and practice by skill, exams added, changed, finished and removed, a
  lecture's progress, depth and Ask Lyceo, notes started, sent twice, filed, moved and written on, the refusals,
  what each kept in storage, and both opened again from that storage. Every answer was the same. The one intended
  difference is a lab's name in a lesson (`lab`, with its course, where the demonstration wrote `maya_lab`).
- **Her notes' handwriting**: the seven seed notes, 2,298 strokes, identical stroke for stroke.
- **The pages**: twenty-one pages opened in the demonstration and in the application's showcase and compared
  element by element: My Academy, Study Plan, Exam Readiness, Global Progress, a course, its lectures, three
  lectures with their figures, the Knowledge Tree, Note taking, the four tabs of Learning Identity, the gallery and
  a finished practice (seventeen), and The Four Families, The Builders, an archetype and another family (four).
  The seventeen were the same but for the demonstration's navigation having Group Study, which Block 6 then
  brought in; the four differed when first compared, and Block 3 brought them in. Group Study's five screens were
  compared separately, by their own markup, and are the same.
- **Using it**, in a plain browser with nothing stubbed: thirty-one checks, among them resuming the right lecture
  from Continue Learning, a Quick Check from a recommendation through to its summary, Ask Lyceo, writing on a note,
  filing a note as a lecture, Reset, Leave, a visitor's own session left as it was, and no request to the API, to
  Supabase or to the upload service from start to finish.
- A digest of her opening answers on that day is pinned in `tests/showcase.test.ts`, so a change to her data is a
  change someone made on purpose.
