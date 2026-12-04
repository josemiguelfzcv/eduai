// The way into a workspace preview draws Lyceo's mark from the one copy the workspaces hold. Nothing else runs here:
// the entries on the page are links.
import { lyceoMark } from './lyceo-mark.js';

for (const place of document.querySelectorAll('[data-lyceo-mark]')) place.innerHTML = lyceoMark();
