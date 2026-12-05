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
