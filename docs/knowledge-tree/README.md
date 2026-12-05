# Tree of Knowledge: the approved pictures

The course's tree (`/courses/<id>/knowledge-tree`, shown as **Knowledge Tree**; `/courses/<id>/knowledge-map` redirects
there; and the development gallery at `/dev/tree/cinematic`) is drawn on
finished pictures of the Lyceum olive. This page says which pictures those are, where each came from, what was
measured on them and what was decided when they were put in. The code that uses them is in
`app/components/knowledge/plate/` and `app/lib/knowledge-tree/plate.ts`.

## What is real, what is a demonstration, what is not there yet

| | |
| --- | --- |
| Real | The scene shows a course as its records hold it: its lectures (or areas) as medallions, its skills in the policy's own states, the counts in words. Nothing is celebrated on arrival; the golden light answers only to skills really confirmed. |
| Demonstration | The gallery's courses are synthetic (SYN 210), and so are its outline by area and the drawings it names for its five areas. Lyceo does not produce an outline by area today. |
| Not there | A badge for anything but "every skill of this branch is confirmed". Prerequisites and unlocks. A drawing chosen by Lyceo for a branch: a real course's medallions carry the lecture's number. |

## The kit approved on 2026-12-04

Delivered as `Lyceo-Tree-Claude.zip`. What it held and what became of each part:

| In the kit | In the app |
| --- | --- |
| `art/tree-overview.webp` (1672 × 941, 744 178 bytes) | `public/images/lyceo/tree/olive/plate.webp`, byte for byte. The picture the whole tree is shown on. |
| `art/tree-overview-master.png` | Not in the repository. Everything in `olive/` beside the picture, and `plate/olive.json`, was measured on it. |
| `art/modeling.webp`, `time-response.webp`, `stability.webp`, `frequency-methods.webp`, `control-design.webp` | `public/images/lyceo/tree/limbs/<limb>/plate.webp`, byte for byte: `crown`, `east-high`, `west`, `east`, `west-low`, in that order. |
| `branches.json` (where the five medallions sit on the overview) | The five `anchor` places in `plate/olive.json`, to the pixel. |
| `medallions/*.svg` (frame and drawing) | The frame is `LimbMedallion` (`plate/Medallion.tsx`); the five drawings are in `glyphs.tsx` under the kit's own names. |
| `medallion.css` | The rules under `.tok-plate-area` in `plate/plate.css`, with the same measures. |
| `preview.html`, `preview.css` | Not shipped. The summary's place and dress follow them. |
| `referencia-medallones.webp` | Not shipped. It was the reference for the discs, the drawings, the name tag and the badge only; the golden ribbon it shows was discarded by the brief. |

The tests pin the six delivered pictures by size and SHA-256 (`tests/knowledge-tree-plate.test.ts`,
`tests/knowledge-tree-close.test.ts`).

### A picture per limb, not per subject

The five close views are pictures of the tree's own limbs: each shows the limb its medallion sits on in the
overview. The kit names them after the areas of SYN 210 because that course has one area on each limb. In the app
they go by the limb, so any branch of any course opens in the picture of the limb it took, and a course with more
than five branches (which takes the limbs a page at a time) sees the same five pictures on every page.

| Limb (order a course takes them) | Kit's name | Places for a branch's parts |
| --- | --- | --- |
| `crown` | modeling | 5 |
| `east-high` | time-response | 5 |
| `west` | stability | 5 |
| `east` | frequency-methods | 5 |
| `west-low` | control-design | 6 |

`public/images/lyceo/tree/branch/` is the one close-up every branch opened in before. It is kept for a limb that has
no picture of its own (`closeOf` in `plate.ts`); with these five, no limb uses it.

## What was measured, and how to measure again

`scripts/art/tree_plate_maps.py` reads one picture and writes, beside it: `maps.png` (how near each pixel is, what
sways, where the light shafts are), `thread.png` (the golden thread's vein along each limb), `occlusion.webp`,
`surface.webp`, `light.webp`, an `energy-*.webp` per limb, and `scene.json` (limbs, places, the pedestal's face).
What a person marked by eye for each picture is at the top of that script, with the reason for every exception.

```
python3 scripts/art/tree_plate_maps.py olive <tree-overview-master.png> <out> --depth <depth model .onnx> --debug check.jpg
python3 scripts/art/tree_plate_maps.py west  <stability as .png>        <out> --depth <depth model .onnx> --debug check.jpg
```

Then the files go to `public/images/lyceo/tree/olive/` (or `limbs/<limb>/`), `scene.json` to
`app/lib/knowledge-tree/plate/olive.json` (or `limb-<limb>.json`), and the delivered `.webp` replaces the
`plate.webp` the script wrote. The depth estimate runs on the machine (Depth Anything V2 Small); no service is called.

The golden thread, its texture, its travelling pulses and its answer to progress are the ones the scene already had
(`plate/LivingPlate.tsx`, and the `Energy` drawing in `plate/PlateScene.tsx`). Only where it runs was measured anew,
on each of the six pictures.

## How it is framed

- The overview is shown whole: as small as it can be drawn and still cover the scene. It is the picture that holds
  the wider field (the one before it sits inside it at 77% of its size), so nothing is drawn smaller than that and
  nothing stands in above it. The gallery's "Framing" experiment and its mirrored, out-of-focus strip are gone.
- It is framed against the window, not against the scene alone (`plateOverview`): the menu at the left opens and
  closes over the picture without moving or resizing it. If the scene is so narrow that a medallion would be cut,
  the picture moves over just enough to hold all five.
- A limb's medallion is the approved disc at the approved measure (`limbMedallion`): 5.4% of the picture's width,
  between 52 and 90 pixels on screen.
- Pressing a medallion sends the camera toward that medallion, and the limb's own picture comes in over the move.
  The picture is fetched when the pointer or the keyboard comes to the medallion. Coming back, the overview is
  framed as it was and the keyboard is on the medallion the student left from.

## Where the page says where the student is

Over the whole tree: the course, "Tree of Knowledge", how many skills are confirmed and one line on how to go on, in
a small panel by the steps at the picture's lower left, above the Tree and List switch. The paragraph and the count
of every state are in the list view. In a branch the scene's own panel stands in the same place: the branch's name,
its counts and "Back to tree". The close-up keeps its places above that panel.

In a narrow scene (a small window with the menu open) three things give way, so that nothing is left half covered:

- Where the summary stands over the name carved on the pedestal, the carved name is not shown; the summary says the
  course's name too (`inscriptionReach`, `standsOver`).
- Beside the inspector, the branch's panel keeps to the part of the scene the inspector leaves, and the way back goes
  under what it says.
- A close view too large for the part of the scene left uncovered shows the branch's first part when it opens, and
  then follows what is looked at (`closeFocus`). A scene with room for every place is not affected.

## Decided without an explicit instruction

Each can be changed without touching the rest.

1. **Pictures by limb.** See above. The alternative (the five pictures only for SYN 210's five areas, every other
   course in the old close-up) would have left real courses with one background for every branch.
2. **The summary above the Tree and List switch**, not beside it. Beside it, the pages' buttons under the tree no
   longer fit next to the inspector on a 14-inch screen.
3. **In a branch, the way back is at the panel's right**, so the panel is three lines tall and the wood above it
   stays in sight. The preview has it under the name.
4. **The close-up's medallions keep their look** (travertine, brass rim, the state as a material). The kit's
   reference was for the whole tree's medallions only.
5. **The course's name stays carved on the pedestal**, measured on the new stone between its two laurels. The kit
   does not show it and does not ask for it to go.
6. **The synthetic course was edited so one area is wholly confirmed** (Modeling), as the kit's preview shows, and
   the review that area had is now in Time response. The total is the same (18 of 50). Synthetic data only.
7. **The kit's "70%"** names the framing of the old gallery control. Measured on the pictures, the old overview is
   77% of its size inside the new one; the new one is shown whole either way.
8. **Five places in four of the pictures**, six in one. A sixth would have stood behind a leaf, on a neighbour's
   name, or so far right that the inspector covers it in a short window.

## Limits

- Not checked on a real graphics card, on Safari, or with a real course's data: the checks ran in a headless Chrome
  with software rendering, on the gallery's synthetic courses.
- In a window under about 820 pixels high the tallest close view (`west`; `crown` under about 785) no longer shows
  all its places at once; the camera then follows the place being looked at, as it already did in small windows.
- On a phone-width scene the five medallions do not all fit; their middle is shown. The list view says the same.
- With the menu open on a 14-inch screen the summary stands over the pedestal's left laurel (the carved name is
  clear of it). With the menu closed it stands by the steps, clear of the pedestal.
- The close-up kept for a limb without a picture was laid out for a heading at the top of the scene. Under the
  panel at the lower left, the name of its last place has no clear spot on a 14-inch screen. No limb uses it.
- Each close view loads about 1.2 to 1.5 MB the first time it is opened (the picture is 0.5 to 0.7 MB of that).
