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
