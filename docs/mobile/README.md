# Lyceo on iPhone and iPad — first web app version

This version adapts the existing Lyceo application to smaller screens and adds Home Screen installation. It uses the existing account, course materials, learning evidence, and exam services. There is no separate mobile database or second pedagogical engine.

## What changes

| Area | Phone | iPad and wider screens |
| --- | --- | --- |
| Navigation | Compact header; the existing course tree opens in a modal drawer. | Drawer below 1024 CSS pixels, existing sidebar when more space is available. An already-open drawer remains open during rotation, preserving an Add Course draft. |
| My Academy | Course cards stack; course-list progress moves below each title. | Content-width breakpoints also work in Split View. |
| Lessons | Readable text, wrapping controls, bounded selection actions, and reduced side padding. | The lesson keeps its reading width; Ask Lyceo is beside it when space permits and opens over it otherwise. |
| Ask Lyceo | Full available phone width, touch controls, and composer padding above the Home indicator. | The conversation stays mounted when opened or closed. Only the wide, side-by-side layout exposes the resize handle. |
| Exam Readiness | Scope/material selectors, question controls, written answers, mock progress, and dialogs fit narrow screens. | Existing large-screen layout is retained, with larger touch targets on touch devices. |
| Exercise photos | Attach file keeps the regular chooser; Take photo requests the rear camera. Browser-decodable photos, including HEIC/HEIF, become JPEG before the existing transcription request. | Same upload/transcription flow. If the browser cannot decode a photo, the UI asks for JPEG/PNG or another photo. |
| Study Plan | Cards stack, metrics wrap, and the seven-day calendar scrolls within its card. | Layout follows available content width, including Split View. |
| Installation | `/install` explains Safari's Add to Home Screen flow. | Add Lyceo separately on each device; use the same account for saved work. |

The root viewport supports display cutouts and the Home indicator. A small client component exposes the visible viewport height and offset to the shell/dialogs so the virtual keyboard can reduce the study area. Pinch zoom remains enabled. Device testing is still required to verify Safari's actual keyboard, rotation, and selection behavior.

## Install without the App Store

Use a working **HTTPS deployment** of this branch. On the iPhone or iPad:

1. Open that deployment in Safari.
2. Open Share (through the page menu if necessary).
3. Choose **Add to Home Screen**. On iPad, use **View More** if the option is hidden.
4. Keep **Open as Web App** enabled when the switch is offered, then tap **Add**.
5. Open Lyceo's icon and sign in if prompted.

The installed web app may need its own initial sign-in even if Safari is already signed in. Saved progress follows the account and the deployment's backend. An unsent answer or open local draft is not automatically transferred between devices.

`http://localhost:3000` on a Mac is only that Mac's development server. It is not an address another device can use away from the Mac. `/install` explains this when it detects localhost or an HTTP preview.

## Hosting this version for device review

The code is prepared as a review branch. Publishing source code and passing CI do not, by themselves, create a functioning mobile deployment.

The repository's Vercel integration has created an HTTPS preview for `feat/mobile-ipad-v1`:

https://eduai-git-feat-mobile-ipad-v1-josemiguelfzcvs-projects.vercel.app/install

This uses the project's existing Preview configuration. The installation page, manifest, service worker, offline page, and Apple touch icon returned HTTP 200 during verification. Account sign-in and a real study session on a device remain to be checked. The review is tracked in https://github.com/josemiguelfzcv/eduai/pull/5.

Use a preview or staging deployment with the same reviewed backend configuration as the current learning environment. The HTTPS origin must be allowed by Supabase's authentication redirect configuration and by the materials bucket's upload CORS policy. Keep preview configuration separate from production. Follow the repository's existing staging/environment checks; do not copy local secrets into source files or documentation.

The mobile change itself adds no database migration. Its parent pedagogical-engine branch includes the existing learning-evidence and exam-deletion migrations. Those must already be applied to whichever staging database hosts that branch. A successful frontend build cannot establish that a remote database has these migrations.

Relevant public routes/assets:

- `/install`: installation instructions.
- `/manifest.webmanifest`: app identity, scope, standalone display, and shortcuts.
- `/mobile-icon/180`, `/mobile-icon/192`, `/mobile-icon/512`, `/mobile-icon/maskable`: PNG assets generated from the existing Lyceo mark.
- `/lyceo-sw.js`: minimal production service worker.
- `/offline.html`: generic reconnection page.

## Connectivity and saved work

Course loading, AI teaching, grading, photo transcription, and saving answers continue to require a connection.

The service worker stores only the public `/offline.html` document. It does not cache authenticated pages, API responses, course materials, or answers; it does not queue requests. Failed full-page navigations can display the generic reconnection page. In-app requests continue to use the application's existing loading/error handling.

New service workers use normal activation rather than forcing an update over an active exam. Installation and online study still work if service-worker registration is unavailable. No push notifications, downloadable offline courses, or new Apple Pencil handwriting recognition are introduced by this change.

## Validation

Automated checks cover the app manifest and actual PNG output, plus service-worker privacy boundaries and offline navigation behavior. Photo-input tests cover local conversion handoff, size bounds, unsupported-image feedback, and cleanup; they do not emulate Safari's native HEIC codec.

Implementation checks passed: full typecheck and ESLint, all 257 UI regression tests, all five manifest/icon/service-worker tests, and the production build. Vercel also built the preview successfully.

The existing UI regression suite covers course navigation, My Academy, lessons, exam evidence, and deletion. Exact-markup assertions were updated where responsive class hooks were added; their semantic checks remain intact.

Before treating this version as device-validated, check a working HTTPS staging deployment on:

- iPhone Safari and the Home Screen app, including a narrow display and landscape.
- iPad portrait, landscape, and Split View, including rotation with Add Course open.
- Search, Add Course, Ask Lyceo, and exam answers with the software keyboard visible.
- Navigation and dialogs with a hardware keyboard: focus, Escape, and return to the opening control.
- Camera, photo library, and a representative HEIC/JPEG handwritten solution; verify the extracted text before submitting it.
- A saved answer or completed session after opening the same account on another device.
- A disconnected full-page navigation followed by reconnection; verify that unsent work is not represented as saved.

No real iPhone/iPad browser session was available in the implementation environment. Passing automated tests and the production build does not replace those device checks.

## Primary references

- Apple, iPhone web apps: https://support.apple.com/en-ie/guide/iphone/iphea86e5236/ios
- Apple, iPad web apps: https://support.apple.com/en-gb/guide/ipad/ipad8f1f7a29/ipados
- Next.js, progressive web apps: https://nextjs.org/docs/app/guides/progressive-web-apps
- Next.js, viewport configuration: https://nextjs.org/docs/app/api-reference/functions/generate-viewport
- WebKit, Safari 17 HEIC support: https://webkit.org/blog/14445/webkit-features-in-safari-17-0/
- WebKit, Home Screen web-app storage behavior: https://webkit.org/blog/14787/webkit-features-in-safari-17-2/
