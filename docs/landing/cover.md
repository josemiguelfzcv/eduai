# The landing's cover and Lyceo's logo

What the first screen of the landing is made of, where each file comes from, and what was and was not checked.
Written on 4 December 2026, when the founder replaced the cover and named the logo in it the official one.

## The cover

The cover is the founder's picture of a terrace at sunset: a tree overhead at the left, the low sun behind a bush,
hills, a temple on its hill, a bench with books, and a marble pergola under bougainvillea at the right.

The picture he delivered is a design of the whole page. It has the logo, the menu, the headline, the two lines
under it and both buttons drawn into its pixels. The page draws all of those itself, as real text and real
controls, so the app's picture is that design **with the lettering taken out**:

| File | What it is |
| --- | --- |
| `public/images/lyceo/landing/01_cover_terrace_at_sunset.webp` | the cover, 1668 × 1082 |
| `public/images/lyceo/landing/01_cover_terrace_at_sunset_2x.webp` | the same at 3336 × 2164, for dense screens |

`scripts/art/cover_plate.py <the design>` makes both. Nothing is generated: where a piece of lettering stood, the
sky round it is carried across (each pixel the mean of its neighbours, so a filled place can never be lighter or
darker than what surrounds it), and the filled places get the same faint grain the sky has. Run on the delivered
design it reproduces the two files byte for byte; `tests/landing-cover.test.ts` pins them.

The design itself (6672 × 4328, 48 MB) is not in the repository. Keep it: the scripts need it to be run again.

### How the page uses it

`Hero` (`app/components/landing/Hero.tsx`) fills the window. The picture is taller than any window the section
takes, so it always fits by its width and keeps its **top**, where the tree's leaves are; a shorter window loses the
foot of the bench. On a 1512 × 870 window that is the bottom tenth of the picture.

The words sit where the design sets them, measured on the page against the design, and are lettered as it letters
them: the headline in the display face's medium weight with "motion" in its italic, the name and the menu in the
same face, Log in as an outline. (The previous cover had a heavier headline, a sans-serif menu and a filled Log in;
that lettering is one commit, the last of this work, and reverting it brings the previous one back.) Two things are
deliberately not the design's:

- **Sizes.** The headline, the menu and the logo are set a little smaller than drawn (between eight and nine
  tenths), as they were for the previous cover, when the drawn sizes proved overwhelming at full screen.
- **The first button.** The design says "Get Started Free"; the page keeps "Enter the Academy". Changing it is a
  product decision (it promises a price), and nobody has made it.

The menu follows the design in its layout too: the logo, the four places, and Log in right after them, all over the
sky, because the pergola now takes the right of the picture.

**Log in does one thing the design does not show.** On 4 December the founder asked for the ways into Lyceo
Professors and Lyceo Business on the main page: first in plain sight, as two small pills under the cover's two
buttons, and later the same day out of sight until someone asks for them. So the cover has only its own two buttons
again, and Log in, which looks as the design draws it, opens a small sheet under itself when pressed (`LogInWays` in
`SiteNav.tsx`), on the same paper as the one Product drops. It holds the three ways in:

| Choice | What it does |
| --- | --- |
| Students | The site's own Google sign-in, the one every "Get started" starts, on the way to My Academy |
| Professors | Goes to `/professors/login`, the way into the Lyceo Professors preview |
| Business | Goes to `/business/login`, the way into the Lyceo Business preview |

The two workspaces are named as previews there because that is what they are; where they lead is described with
[the workspaces](../workspaces/README.md). A visitor who already has a session finds My Academy where Log in stands,
as before, and still reaches the two workspaces from Product and from the footer. The cover's first button takes a
student straight to Google, without the sheet.

The sheet is a menu to the keyboard as well: Log in says it opens one, the arrows move through the three choices,
Escape closes it and returns to Log in, and it closes by itself when the keyboard or a press goes elsewhere. Product's
menu and it are never open together. On a phone it hangs from Log in's left edge and is as wide as the window leaves.

## What moves

Once the page runs, a canvas over the picture redraws it with three things alive
(`app/components/landing/HeroScene.tsx`): **leaves** carried by a wind from the right, **clouds** crossing the sky
to the left, and the **sun's rays** fanning out from the sun, rising and falling.

Nothing else moves, and that is held by construction, not by tuning. The scene reads two small pictures made from
the cover by `scripts/art/cover_scene.py`:

| File | What it holds |
| --- | --- |
| `public/images/lyceo/derived/cover-motion.webp` | red: how far a place may be carried; green: where the open sky is; blue: where the rays show |
| `public/images/lyceo/derived/cover-clouds.webp` | the clouds on their own, as a belt that goes round |

- **Red is above zero on leaves only** (and on the sky just round them, so a leaf's outline can move). It is
  exactly zero on the tree's trunk and branch, the hills, the temple, the pergola's marble and timber, the bench,
  the books and the floor. The script refuses to write a map that is not.
- **No leaf is carried farther than 0.62 of its distance from the nearest still thing**, so a moving leaf never
  pulls stone or land along with it, and nothing folds over. The wind's strengths in the scene add up to 33.1 of
  the map's pixels where red is full; the map was made for 34, and a test holds the two together.
- **Clouds are changed only where green says open sky**, so they pass behind the leaves, the temple and the
  pergola. What the scene moves is what each cloud *adds* to the sky under it; with the belt where it started the
  picture is exactly the delivered one.
- **Rays show only where blue says**: the sky, and more faintly the far hills, fading out as the land comes nearer.

How much each plant moves, in the map's pixels (the picture is 2000 of them wide):

| Plant | Carried at most | On average |
| --- | --- | --- |
| The tree's leaves | 34 | 14 |
| The bush by the sun | 28 | 16 |
| The two shrubs behind the bench | 10 | 7 |
| The two olives | 8 | 6 |
| The vines and bougainvillea | 18 | 2 |

The vines move least on purpose. Most of their leaves lie against marble, and a leaf can only be carried as far as
the stone beside it allows; the strand that hangs free in front of the sky moves more.

People who prefer reduced motion, and browsers without WebGL, get the still picture.

### What was checked, and how

- In a browser drawing in software (no graphics card here), nine frames over fourteen seconds were compared pixel
  by pixel at 2000 × 1250. Over everything that must stay still, 41% of the window, **no pixel changed by a single
  level**: the tree's wood, the land with the temple and the terrace, the pergola's stone.
- At 1512 × 870 on a dense screen the canvas's picture is as sharp as the plain image under it and sits within a
  third of a device pixel of it.
- The clouds were followed for two and a half minutes: no trace is left where they started.

**Not checked:** how smoothly it runs on a real graphics card, and Safari. Both need the founder's M5.

### Changing it

- *More or less wind:* `WIND` in `HeroScene.tsx`. Its total must stay within `CARRY` in `cover_scene.py`
  (a test fails otherwise); to go beyond, raise `CARRY`, run the script again, and commit the new map.
- *Faster or slower clouds:* `CLOUD_SPEED`. *Stronger or fainter rays:* the last line of the rays in the shader.
- *Another picture:* the outlines and colours in both scripts are for this one. A new picture needs its own.

## The logo

The official logo is the one drawn in that design: **a laurel wreath round an Ionic column, with the name beside
it**. `LyceoMark` (`app/components/LyceoMark.tsx`) is the mark; the name is set in Newsreader, the app's own
display face, as the wordmark already was.

**There is no drawing of the mark on its own.** In the design it is about 270 × 200 pixels of a picture enlarged
four times, so about 67 × 50 pixels of real detail. `scripts/art/logo_mark.py` traced it from there: the wreath and
the capital keep the outline found; the neck and the four flutes are set down as the straight, evenly spaced bars
they measure. It is faithful at the sizes the app uses (17 to 44 pixels tall) and visibly approximate enlarged: the
leaves are rounder than drawn. **A vector drawing from the logo's author would replace the path in `LyceoMark`**, and
with it the three copies of that path a static file has to hold: `app/icon.svg`, and the workspaces'
`public/workspaces/assets/lyceo-mark.js` and `favicon.svg`. `tests/ui/logo.test.tsx` holds the four equal, so a copy
left behind fails there.

Where the app shows a logo, it is now this one:

| Place | File |
| --- | --- |
| The landing's menu, also when scrolled | `landing/SiteNav.tsx` |
| The landing's footer | `landing/Closing.tsx` |
| The app's screens shown in sections 2 and 3 | `landing/AcademyPreview.tsx`, `landing/LearningPreview.tsx` |
| The stone in the Lyceum section | `landing/LyceumSection.tsx` |
| The app's sidebar, open and collapsed | `shell/Sidebar.tsx` |
| Lyceo's name over its answers | `learn/AskPanel.tsx` |
| The older header (privacy, the sample lesson) | `Logo.tsx`, in place of the theta |
| The browser tab | `app/icon.svg`, in place of the theta |
| The two development galleries | `dev/figures`, `dev/reading` |
| Lyceo Professors and Lyceo Business, beside the name in their sidebars, and their browser tab | `public/workspaces/assets/lyceo-mark.js`, `favicon.svg` (see [the workspaces](../workspaces/README.md)) |

The laurel on its own (`LaurelMark`) stays where it was never the logo: as an icon on Learning Identity's approved
pages, and as the faint wreath in the corner of the green card on My Academy. A test lists both sets of files.

**Places a logo may appear that are not in this repository**, and so were not changed: the sign-in screen Google
shows (the name and logo set in the Google Cloud console's consent screen), any e-mails Supabase sends, the
project's avatar on Vercel and on GitHub, and anything already printed or posted. The mark for those is
`app/icon.svg`, or `LyceoMark`'s path on a transparent ground.
