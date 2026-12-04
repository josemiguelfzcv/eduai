# Learning Identity: the interface demonstration

The Learning Identity section, built and working on a made-up student. It shows what a student would see. It does not classify anyone: the example is The Architect because that archetype has approved artwork, and it is the example by construction.

Nothing here reads an account, calls a model, writes to a database or records an event. The scoring policy, real classification, persistence and the social features are not part of it (see the end of this page and the [audit](audit.md)).

## Opening it

```bash
npm run dev
# http://localhost:3000/dev/identity
```

It opens where the development galleries open: on a developer's machine and on a preview, never in production (`devGalleryOpen` in `app/lib/server/dev-gallery.ts`). The layout and each page decide this for themselves when they are asked for. It does not depend on the Tree of Knowledge's flags, and no page a student opens links to it.

A strip at the bottom left of the page chooses what is being looked at:

| Control | What it does |
| --- | --- |
| State | **Forming**: no result yet. **Ready**: a result waits for the reveal. **Revealed**: the profile. |
| Reduced motion | Shows the section as it is with motion reduced, whatever the device says. |
| Reset | Back to Ready, as on a first visit. |
| Hide | Removes the strip until the page is reloaded. |

The same from the address: `?state=forming`, `?state=ready`, `?state=revealed`, `?calm`, `?clean` (no strip).

**What it remembers.** One thing: whether the made-up student has seen the reveal, so that a reload does not undo it. It is kept in the tab's session storage under `lyceo:demo:learning-identity:v1` and nowhere else. Reset clears it; closing the tab clears it.

## The pages

The four tabs are the section's own places, always in this order. Families and archetypes are reached from My Archetype and sit under it, with a trail back.

| Page | Address under `/dev/identity` | Drawn from | Status |
| --- | --- | --- | --- |
| Overview | `/` | `references/ui/01-overview-reference.png` | Follows the recovered mockup's body |
| My Archetype | `/archetype` | `references/ui/00-my-archetype-master.webp` | Follows the principal mockup |
| Performance | `/performance` | None | **Proposed layout** |
| Learning Insights | `/insights` | None | **Proposed layout** |
| The Four Families | `/archetype/families` | `references/ui/02-four-families-reference.png` | Follows the recovered mockup |
| A family | `/archetype/families/<family>` | `references/ui/03-builders-family-reference.png` | Follows the recovered mockup for The Builders; the other three use the same template |
| An archetype | `/archetype/families/<family>/<archetype>` | None | **Proposed layout**, one template for all twelve |
| Share identity | A dialog | None | **Proposed interaction** |
| Identity evolution | A dialog | None | **Proposed interaction** |
| The reveal | On My Archetype | The brief; `assets/awakening-empty-hall.png` | Simplified as asked: 3.7 s, one fixed room |

The references are the files of the handoff package (revision 2). They are not in this repository.

**Where the result differs from the mockups, and why.**

- The period and the share control sit at the right end of the tab row. In the mockups they are in the top right corner, which in the live shell belongs to search, notifications and the account.
- The sidebar is the live one, shared with the rest of Lyceo: its width, logo, places and course list are the app's. It shows Learning Identity only inside this demonstration. The temple at its foot is the painting of the approved Four Families mockup, cut out of it as it is (see "The pictures"). The mockup's own list is shorter than the app's, so on a window shorter than about 900px the app's list scrolls above the temple, and at 760px or less the temple is not drawn.
- Outside The Architect there are no sculptures. Families and the other eleven archetypes are drawn by an emblem or a medal.
- The Architect's statue is the approved, isolated one. It is cropped as closely as the principal mockup crops its figure, but it is a different sculpture in a different pose (in profile, a compass in hand) and no styling makes the two the same.
- The mockup's family page had a fifth tab. Here it is reached from My Archetype, as the specification asks.
- "Next teaching adjustment" reads "Suggested teaching response", marked as not applied: nothing in Lyceo adapts a lesson from these.
- The circle shows initials, not faces.
- The Overview's study time reads 10h 55m where the mockup reads 12h 40m. The week's bars follow the mockup's chart, and the figure above them is their sum.
- Text keeps Lyceo's reading size and typefaces (Newsreader and Inter). The mockups' sans is another face, and their small text is smaller. Pages scroll where their content needs it; nothing was shrunk to avoid it.
- Each pattern under "Why this is you" opens onto its example, so its row carries a small chevron the mockup does not draw.
- A catalogue entry that is not the student's is described in the third person ("Learns by…"). Only the student's own says "You…".
- The "You" mark on the student's archetype is ivory on gold, as the mockups draw it, on a deeper gold (`#946c1b`). On the mockups' gold its small letters read at about 2.7 to 1; on this one, approved by the founder for that reason, at 4.6 to 1. It is written once: `YOU_MARK` in `app/components/identity/parts.tsx`.

## The four states

| State | What the student sees |
| --- | --- |
| Forming | The profile's own stage, with the colonnade where the figure will stand, and words. No figure about the identity, no threshold, nothing to count down. The other tabs and the catalogue stay open. |
| Ready | The empty hall and two buttons: reveal, or skip to the profile. Nothing starts by itself. The hall is shown here and during the reveal, and nowhere else. |
| Revealing | The family, then the figure on the pedestal, then the name: 3.7 s. It can be skipped at any moment. With motion reduced nothing moves or eases: the result is shown and held for 1.8 s. |
| Revealed | The whole profile. The reveal can be replayed; replaying changes nothing. |

**Before the reveal nothing gives the result away.** No name in a hero, no "You" on a card, no "Your family" on a family, and the statue is not in the page. The pages cannot leak it by accident: they read `mine` from `IdentityProvider`, which is null until the reveal is over. Only the reveal reads what is coming.

The reveal presents a result that already exists. It does not look for one and does not cycle through the others. The pictures it needs are fetched and decoded before it can be started; if the room cannot be loaded it plays on a plain stage, and if the statue cannot be loaded the profile stands on the archetype's medal.

## How it is put together

| Part | Where | What it holds |
| --- | --- | --- |
| Catalogue | `app/lib/learning-identity/catalog.ts`, `emblems.ts` | The four families and twelve archetypes. The same for everyone, about no one. |
| Data boundary | `app/lib/learning-identity/types.ts` | What the pages are given about one student: `IdentityData`. No weight, threshold, confidence or dimension. |
| Figures | `app/lib/learning-identity/metrics.ts` | Pure functions from one `ActivityRecord`. They know nothing of the catalogue. |
| Addresses | `app/lib/learning-identity/paths.ts` | Every page's address under whatever base the section is mounted at. |
| The card | `app/lib/learning-identity/share.ts` | Built from the catalogue alone, so it cannot carry anything of the student's. |
| Pages | `app/components/identity/` | The section. Handed its data; makes no request and stores nothing. |
| The made-up student | `app/lib/learning-identity/demo/fixture.ts` | Imported by one file only. |
| The demonstration | `app/dev/identity/` | The shell, the made-up student, the strip. |

To show a real student one day, something would hand `IdentityProvider` an `IdentityData` with `mode: 'live'` and mount the same pages at a real address. Nothing in the pages changes. That source does not exist: see what is pending.

The shell changed in two places, both in `app/components/shell/Sidebar.tsx`. `SidebarPlaces` lets whatever is drawn inside add a place after the three, and `SidebarFoot` lets it put a picture at the sidebar's foot. Only Learning Identity uses them, through this demonstration; with neither given, the sidebar is as it was.

## The figures

All made up, written out by hand in the fixture: eight weeks ending on Sunday 29 November 2026, so that "Last 7 days" is one whole week. Every figure on every page is computed from those rows, so the Overview and Performance cannot disagree.

| Figure | How it is counted here |
| --- | --- |
| Study time | Minutes of active study: reading on, answering, asking. Never time with a tab open. |
| Active days | Days with at least ten minutes of active study, or at least one practice question answered. |
| Practice accuracy | First answers that were right, out of first answers. A second answer to the same question counts toward neither. No answers: no figure, not zero. |
| Skills confirmed | Skills in Confirmed at the end of the period, as Lyceo's mastery policy decides it. The fixture lists which and when; nothing here decides it. |
| Change | Against the period of the same length just before. The whole term has nothing to compare with. |

These definitions are a proposal for the day the record is Lyceo's own. Today Lyceo counts active seconds for study sessions only and does not record reading time (audit, section 2.4), so study time could not be shown for a real student yet.

Choosing another period changes the figures and nothing else. The archetype does not depend on it.

## What is synthetic, provisional or proposed

**Synthetic.** The student, both courses' activity, every answer and minute, the patterns, strengths and growth opportunities, the insights and their examples, the evolution timeline and the three people of the circle. Each is labelled where it is shown: "Illustrative profile", "Demo data", "Synthetic example", "Synthetic timeline", "Illustrative example".

**Provisional artwork.** The family emblems, the archetype glyphs and the medals are drawings made for this demonstration. The Builders' three medallions show the objects of the principal mockup (a plan under a compass, a summit, a gear) as SVG drawings in a light laurel: they stand in for the mockup's sculpted reliefs and do not reproduce them. The other nine medals show a line glyph in the same frame. All of it stands in until each family and archetype has art of its own.

**Provisional words.** The Builders' texts and the four families' summaries come from the mockups. The mottos, philosophies and strengths of the other three families, and the descriptions, tendencies and strategies of all twelve archetypes, were written for the catalogue and wait for the founder's wording.

**Proposed.** The Performance and Learning Insights layouts, the archetype page, the share card and the evolution timeline, as marked in the table above.

## The pictures

| File | Made from | Change |
| --- | --- | --- |
| `public/images/lyceo/identity/architect.webp` (sha256 `bd4e093a…`) | `assets/architect-isolated.png` (sha256 `2df64417…`) | Re-encoded as WebP, same 1024 × 1536. The transparent edge is identical to the source's; nothing was redrawn. |
| `public/images/lyceo/identity/hall.webp` (sha256 `73040db2…`) | `assets/awakening-empty-hall.png` (sha256 `a6e8f139…`) | Re-encoded as WebP, same 1672 × 941. |
| `public/images/lyceo/identity/temple.webp` (sha256 `e02929dd…`) | `references/ui/02-four-families-reference.png` (sha256 `969ad2bc…`), the painting at the foot of its sidebar | Cut out as it is: x 0–254, y 556–940 of the 1671 × 941 mockup, saved without loss. The file decodes to the same pixels as that part of the mockup. Nothing was generated, redrawn, sharpened or enlarged. |

**The temple at the foot of the sidebar** is the one the founder chose, and only that one: the building, its perspective, the stair running down to the right, the cypresses, the foliage and the colours are the mockup's own.

- *What was cut.* From where the painting's sky begins (y 556, under the last line of the mockup's course list) to the foot of the mockup. The three columns at x 255–257 are the mockup's own sidebar edge, a light line and a dark one, and were left out.
- *Its size.* 255 × 385 pixels is all the mockup holds of it. Across the sidebar's 280px it is enlarged 1.1 times on a standard screen and 2.2 times on a Retina one, so it is soft there. No other building is to stand in for it for the sake of resolution; a larger export of this same painting would replace the file and its three numbers in `SIDEBAR_TEMPLE` (`app/components/identity/art.ts`).
- *How it is drawn.* At its own proportion, with no filter, no mask and nothing laid over it. Above it, never over it, the sidebar's green runs into the colour of its top edge. The sidebar's rounded corner cuts its lower right corner, as it cuts the sidebar.
- *The list and the picture.* The navigation stays the app's real one. Its list ends just above the pediment and scrolls there, so no line ever lies over the temple. On a window 760px tall or less the picture is not drawn, and the list keeps no room for it.

Three more pictures are ones Lyceo already had. They approximate artwork of the mockups that was not delivered as separate files:

| Where | Lyceo's picture | What it stands in for | What still differs |
| --- | --- | --- | --- |
| Behind the figure, on a stage | `banners/01_colonnade_sunlit.webp`, only its columns, arches and vines, softened and warmed | The mockup's sunlit columns and dark foliage | A different colonnade, seen from another side |
| Leaves at a stage's edges | `tree/props/frond.webp` | The mockup's sprays of leaves | One hanging olive frond, repeated |
| Over the section's heading | `banners/02_philosopher_library.webp`, only the crown of its olive against the sun | The mockup's leaves in sunlight | An olive's crown, not the mockup's broad leaves |

No picture was generated, and the reference mockups and the older concept images are not in the repository.

The leaves over the heading are drawn at one size whatever the page's width and come in to the right of the tabs, so no leaf sits behind a label. Where the section is narrower than about 1,000px they thin out, and in a 1024px window with the sidebar open there are none.

On a stage the statue is drawn large and close, head and shoulders, at about 1.35 times its earlier size (`--statue-h` in `identity.css`), and its curls stand a little above the stage's top edge. The file is 1024 × 1536, so on a Retina screen it is drawn at about 137% of its pixels; a larger export would be sharper.

In the reveal the statue stands on the hall's pedestal at a place measured once on the two pictures (`HALL_STATUE` in `app/components/identity/art.ts`). The room is one fixed picture; only the figure appears in it.

## What it cannot do, and what is pending

- **Classify anyone.** There is no extractor, no scoring engine and no policy. The policy's parameters have not been supplied and none was invented.
- **Know when an identity is ready.** Forming and ready are states of the fixture, chosen from the strip.
- **Keep anything.** No reveal, share or visit is recorded, and no event is emitted.
- **Adapt teaching.** Insights are suggestions on a page. Nothing in the teaching engine reads them.
- **Connect people.** The circle is three made-up people. There is no list of classmates, no invitation and no profile to open.
- **Publish.** Sharing makes a picture on the student's device. There is no public page and no link.

Each of these waits for the policy, for instrumentation and for its own design and approval, in the order the audit proposes.

## What putting it in the app's navigation would take

Today the section is reached only at `/dev/identity`, on the made-up student, and the sidebar shows it only there. For a signed-in student to find it among My Academy, Study Plan and Global Progress:

1. **A result to show.** The Learning Identity Policy (not supplied), an extractor that turns what Lyceo records into its evidence, and somewhere to keep the result, the day it was revealed and its history: steps 2 to 7 of the [audit](audit.md)'s sequence, which ends with an evaluation before any real student sees a result. Keeping it is a migration, to be designed and approved first. Until then there is nothing true to put on these pages for a real student.
2. **A source of `IdentityData`.** A server route that reads the above for the signed-in student, and nothing of anyone else, and answers with `mode: 'live'`. The pages take it as they take the fixture.
3. **The figures.** Study time, active days, accuracy and skills from the student's own record, by the definitions proposed above. Lyceo does not record reading time today.
4. **A real address and a flag.** The same pages mounted among the app's routes, as `/progress` is, behind a flag that is off by default, with the reveal remembered on the server and not in the tab.
5. **Its place in the sidebar.** One line in `GLOBAL_PLACES` (`app/components/shell/Sidebar.tsx`), shown when the flag is on. Whether the temple then stands at the foot of the sidebar everywhere or only inside the section is still to be decided: today only the section asks for it, and on a window between 760 and about 900px tall it makes the list of courses scroll.
6. **What must not ship as it is.** Your circle (made-up people, and no social backend), the synthetic insights and timeline, the provisional texts of the catalogue and the provisional artwork.
7. **Checks that could not be made here.** Safari, a real GPU, a pass with a screen reader, and how soft the temple and the statue are on a Retina screen.

## Checks

```bash
node --conditions=react-server --import tsx --test tests/learning-identity.test.ts
node --require ./tests/helpers/styles.cjs --import tsx --test tests/ui/learning-identity.test.tsx
```

The first holds the catalogue to its mapping, the figures to the rows they count, the fixture to itself, and the demonstration to its own files. The second draws every page in every state and checks, above all, what must not be said before the reveal.
