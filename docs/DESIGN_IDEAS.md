# Design ideas

Status on 2026-12-20: the owner chose prototype A, **Glass**, with the globe, and Glass now runs every page,
the viz pages included. At his request the prototype files (`explore/`) were deleted the same day (moved to
the macOS Trash), so this file describes the ideas in words, for other pages to use later.

## Glass: decisions and what is left

- **The 3D object: the globe** (chosen by the owner on 2026-12-20, "the globe is sick"). The other shape ideas
  (glass app icons, a glass thread in a knot, a coated camera lens, a noise-displaced blob) were deleted with
  the prototypes.
- **Photographs:** the owner was not sure about year tabs and left the choice to Claude. The site uses one card per
  year on the home page (all six years visible at once; each opens that year), and the Photography page shows
  every photo grouped by year under a sticky year bar. Tabs hid 17 of the 20 photos behind clicks.
- **2021 is included** (confirmed by the owner).
- **Built:** Glass runs the 7 main pages (see the README, "Design"). The globe loads the land data and
  topojson-client from the repo (`viz/nice-weather/`).
- **Still open:**
  - three.js r128 still comes from cdnjs (pinned, with an integrity hash). Vendor it into the repo if the CDN
    ever becomes a problem.
  - Idea, not built: small labels on the globe arcs (place and year) that link to that year's photos.

## Flight (prototype D): one section, not the whole site

The owner likes it, but flying through the whole site feels odd. He is not sure about a single section either.
Ideas to try, each as one short section:

- **Photography page:** fly through the years. Each year is one depth layer, 2026 nearest and 2021 farthest, and
  the year tabs move the camera to a layer.
- **Projects page:** a short intro that flies past the 8 app screens before the project list.
- **About page:** a short timeline, using only facts that the site already states (for example Leo, 2016; the
  Galápagos, 2021; Yuna, 2021).
- **404 page:** a small flight back to the home page.

Rules for any Flight section:
- Keep it short, at most about 3 screens of scroll.
- Give a skip link.
- Turn the 3D motion off under `prefers-reduced-motion`, and show the same items as a plain list.

## Cinematic (prototype B)

- **Already in Glass:** the photo window that opens to the full screen as you scroll (the Photographs opener),
  and the photo that grows out of its tile when you open it.
- **Not used yet:**
  - The full-screen photo hero with the name in a serif. It could be the Photography page header.
  - The app banner that follows the pointer over a list. It could be used on the Projects page list.

## Pixel field (prototype C)

- **Name drawn in dots that move away from the pointer:** a candidate for the Capsule Cove section (a pixel-art
  game) or the 404 page.
- **Images that sharpen from pixels on hover:** a candidate for the Capsule Cove screenshots.

## Rejected directions (do not repeat)

- Home page versions 3 to 5. Version 5 was an illustrated poster, and the owner called it "childish".
- The 4 canvas directions: Editorial, Swiss grid, Dark gallery and Studio ("not sure I fully like any").
- The whole-site redesign with picture chips in a big sentence ("only a little better"). Its files are still in
  the working tree: `css/site.css`, `js/site.js` and the 7 rewritten pages.
- Also see the memory note on the generic "AI look": no cream with serif and rust, no mono caps labels, no coloured
  headline word, no slogans, no plain card grids.
