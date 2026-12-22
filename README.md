# panbrendan.github.io

Personal site. Plain HTML/CSS/JS, no build step: push to `main` and GitHub Pages deploys it.

Preview locally (the pages fetch JSON, so they need a server):

```sh
python3 -m http.server 8000
```

## Adding a project

Add an entry to `data/projects.json`, in the order you want it shown. Entries with `"featured": true`
show as cards on the home page wheel and as full sections on the Projects page; the rest go under
"Earlier work" at the end of the Projects page. The first link is the main one (the App Store, for
apps): it is the solid button on the Projects page, and the link used under "Earlier work".

`color` is the app's own colour, from its icon; it tints the glow behind its Projects section.
White text sits on the home page card, so if `color` is light, add a darker `cardColor` from the same
icon (WCAG AA needs 4.5:1 against white; Brightwork, Yuzu Springs and Kinma have one).

```json
{
  "name": "My Project",
  "featured": true,
  "kind": "Puzzle game · iOS",
  "year": "2026",
  "tagline": "One short line.",
  "description": "A paragraph or two.",
  "highlights": ["Optional bullet", "Another"],
  "tags": ["JavaScript"],
  "icon": "images/projects/icons/my-project.jpg",
  "image": "images/projects/my-project.jpg",
  "imageAlt": "What the image shows",
  "imagePosition": "center top",
  "gallery": [{ "src": "images/projects/extra.jpg", "alt": "..." }],
  "links": [{ "label": "App Store", "url": "https://apps.apple.com/us/app/..." }]
}
```

`icon`, `image`, `imagePosition`, `highlights` and `gallery` only matter for featured projects.
Icons are 256x256 JPGs (the CSS rounds the corners); the live App Store icon is at
`https://itunes.apple.com/lookup?id=APP_ID` under `artworkUrl512`. Cover images display at 7:3
(1400x600). Gallery screenshots are 414x900; a project with `"homeScreen": false` shows one wide
1200x750 image instead.

## Adding a photo album

1. Put a 3200px copy of each photo in `images/NEW_ALBUM/` and a 1400px copy, with the same
   filename, in `images/NEW_ALBUM/thumbnails/`.
   **Strip the metadata first.** Phone photos carry GPS coordinates, and anything in `images/`
   is public. Re-saving through Pillow without `exif=` drops it while keeping the colour profile:
   ```python
   from PIL import Image, ImageOps
   im = Image.open(src); icc = im.info.get('icc_profile')
   im = ImageOps.exif_transpose(im).convert('RGB'); im.thumbnail((3200, 3200)); im.info = {}
   im.save(dst, 'JPEG', quality=86, optimize=True, progressive=True, icc_profile=icc)
   ```
   (`sips` keeps the GPS data, so don't use it for photos.)
2. Add the album to `data/photos.json`. Albums show newest first, in file order. A photo is a
   filename, captioned from the name (`lake_needwood.jpg` shows as "Lake Needwood"), or an
   object with its own caption:
   ```json
   { "name": "My Album", "directory": "NEW_ALBUM",
     "photos": ["lake_needwood.jpg", { "file": "mt_fuji.jpg", "caption": "Mt. Fuji" }] }
   ```

The grid loads thumbnails and the lightbox upgrades to full resolution. If a thumbnail is
missing, the grid falls back to the full-size file.

## Design

### Glass (the 7 main pages, since 2026-12-20)

Chosen by the owner from four prototypes (deleted on 2026-12-20 at his request; the ideas not used yet are
described in [`docs/DESIGN_IDEAS.md`](docs/DESIGN_IDEAS.md)). Black ground, very large type, one live 3D globe, and an
iridescent accent used only for active states and underlines. Dark only, on purpose.

- Files: `css/glass-base.css` (tokens, header, phone menu, footer: every page), `css/glass.css` (the main
  page parts), `js/glass.js` (menu, reveals, scroll effects, projects, photos,
  photo viewer, copy button) and `js/globe.js` (the globe). The 7 pages share one shell (skip link,
  header with "Say hello", phone menu, footer); edit the pages directly.
- Type: [Hanken Grotesk](https://fonts.google.com/specimen/Hanken+Grotesk) 300 to 700. Page titles
  60 to 230px, weight 600, letter-spacing -0.055em; body 17px.
- Tokens (`:root` in `css/glass.css`): `--bg #050506`, `--bg-2 #0c0c10` (cards), `--ink #f4f4f2`,
  `--ink-2 #d4d4d8`, `--dim #8b8b92`, `--line #1d1d22`, `--pink #ff5fb7` (focus, underlines) and
  `--iri` (pink to sun to cyan; the bar under the current nav item and year).
- Home: the globe beside the name; a sentence whose words come into focus as you scroll; the app
  cards on a wheel that turns as you scroll; Data cards; a Galápagos photo window that opens to the
  full screen; one card per photo year (a small stack that fans out on hover; a swipe row on phones);
  the cats.
- The globe (`js/globe.js`, three.js r128 from cdnjs with an integrity hash): land as dots from
  `viz/nice-weather/data/world.json` (Natural Earth via world-atlas) decoded by the vendored
  `vendor/topojson-client.min.js` (shared with the two map pages), and one arc from home (Virginia) to each place the owner has travelled to (24, from his list on
  2026-12-20), coloured by direction. The places are listed in `js/globe.js`; add one there for a new trip. The
  canvas is fixed behind the page and fades out before the element with `data-globe-end`. Pages
  without WebGL simply show no globe.
- Photography: the globe again, a sticky year bar that follows the scroll, every photo grouped by
  year, and a viewer where the photo grows out of its tile (arrow keys, Esc).
- Motion stops under prefers-reduced-motion (the scroll scenes become plain sections).

### Viz pages (Glass on top of `css/style.css`)

The three pages in `viz/` are built on `css/style.css` and their own `style.css`. They load, in order:
`css/style.css`, `css/glass-base.css` (the Glass header, phone menu and footer), `css/glass-viz.css`
(maps the old token names to the Glass palette and widens `.wrap` to the Glass width), then the page's
`style.css`. Each page's dark palette now applies always (`@media all`), with neutral surfaces; the
data colours are unchanged. `js/glass.js` runs the menu. The notes below describe `css/style.css`;
its light values are no longer seen, because `css/glass-viz.css` overrides them.

White page, near-black type, one accent colour, and the photos doing the work. The accent is the
water in the Galápagos photo at the top of the home page. There are no cards, shadows, gradients or
scroll animations: sections are split by rules (a 1px ink rule above each section title, light
lines between rows) and white space. Links are underlined; buttons are only for real actions
(menu, photo filters, lightbox).

Dark mode follows the system setting (`prefers-color-scheme`). There is no theme switch. The old
switch saved `theme` in `localStorage`; `js/main.js` now deletes that key, and nothing sets
`data-theme` any more.

### Type

[Schibsted Grotesk](https://fonts.google.com/specimen/Schibsted+Grotesk) for everything, weights
400 to 700, with Helvetica Neue / Arial as fallbacks. No serif and no webfont mono.

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400..700&display=swap" rel="stylesheet">
```

| Use | Size | Weight |
| --- | --- | --- |
| Page title (h1), `--fs-1` | 40 to 52px, line-height 1.05 | 700 |
| Section title (h2), `--fs-2` | 32 to 38px, line-height 1.05 | 700 |
| Item name, `--fs-3` | 20px | 700 |
| Lede, `--fs-lede` | 18px | 400 |
| Body, `--fs-body` | 17px (16px under 760px), line-height 1.55 | 400 |
| Small (captions, labels, meta), `--fs-small` | 14px; nothing is smaller | 400 to 500 |

Titles are one colour (`--ink`), sentence case, no italic or coloured words. Small labels are
sentence case in `--muted`, never monospace or tracked capitals. Keep text blocks under about
70 characters a line (`max-width: 34em` to `36em`).

### Tokens

All in `:root` in `css/style.css`. The names are the same as before, so the viz pages keep working;
`--rule`, `--on-accent` and the `--fs-*` sizes are new.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#ffffff` | `#0c1517` | page ground |
| `--surface` | `#ffffff` | `#122023` | panels, inputs |
| `--surface-2` | `#f1f2f0` | `#18282b` | image placeholders, quiet fills |
| `--ink` | `#121212` | `#eef3f2` | titles, main text |
| `--ink-2` | `#3a3a3a` | `#c3cdcc` | body copy, ledes |
| `--muted` | `#696969` | `#91a0a1` | captions, labels, meta |
| `--line` | `#e1e1de` | `#23363a` | light rules between rows, borders |
| `--rule` | `#121212` | `#7f9193` | the strong rule above section titles |
| `--accent` | `#0b6e86` | `#52c0d2` | links, active nav, focus ring, list markers |
| `--on-accent` | `#ffffff` | `#08262c` | text on an accent fill |
| `--accent-soft` | `#e2eff2` | `#123138` | rare tinted fill (viz only) |
| `--shadow` | `0 0 0 1px var(--line)` | same | a hairline ring, not a soft shadow |
| `--shadow-lg` | `0 8px 24px rgba(0,0,0,.14)` | `… .5` | floating things only (tooltips, popovers) |
| `--font`, `--sans`, `--serif` | Schibsted Grotesk stack | | `--serif` is an alias kept for the viz pages; there is no serif |
| `--mono` | `ui-monospace, 'SF Mono', Menlo, Consolas, monospace` | | figures in tables, if needed |
| `--inner` | `1240px` | | max content width |
| `--gutter` | `clamp(20px, 4vw, 48px)` | | side padding |
| `--nav-h` | `60px` | | the nav is sticky, solid `--bg`, with a `--line` bottom border |
| `--r`, `--r-lg` | `3px`, `4px` | | corner radius; photos have none |

Shared classes the viz pages can use: `.wrap`, `.page-head` (h1 plus lede `p`), `.section-head`
(h2 with an optional link on the right, ink rule above), `.eyebrow` (a small muted sentence-case
label; the old `.dot` inside it is hidden), `.text-link`, `.plain-link` (ink link with a light
underline, for names in lists), `.btn`.

### Nav

Paths are for root pages. On a viz page, prefix each `href` with `../../` and put
`class="active"` on the Data link. `js/main.js` marks the current page and runs the Menu button.

```html
<nav id="nav" aria-label="Main">
  <div class="wrap nav-inner">
    <a href="index.html" class="nav-logo">Brendan Pan</a>
    <div class="nav-right">
      <button class="nav-toggle" id="nav-toggle" aria-expanded="false" aria-controls="nav-links">Menu</button>
      <ul class="nav-links" id="nav-links">
        <li><a href="about.html">About</a></li>
        <li><a href="projects.html">Projects</a></li>
        <li><a href="data.html">Data</a></li>
        <li><a href="photography.html">Photography</a></li>
        <li><a href="cats.html">Cats</a></li>
        <li><a href="contact.html">Contact</a></li>
      </ul>
    </div>
  </div>
</nav>
```

Remove the old theme button (`.theme-toggle`), the `.nav-mark` "B" box, the three-line
`<span>` hamburger, and the `localStorage` theme `<script>` in `<head>`. The CSS hides the first
two in the meantime.

### Footer

```html
<footer>
  <div class="wrap footer-inner">
    <p>&copy; 2026 Brendan Pan</p>
    <ul class="footer-links">
      <li><a href="mailto:panbrendan@gmail.com">Email</a></li>
      <li><a href="https://github.com/panbrendan" target="_blank" rel="noopener noreferrer">GitHub</a></li>
      <li><a href="https://www.linkedin.com/in/brpan/" target="_blank" rel="noopener noreferrer">LinkedIn</a></li>
    </ul>
  </div>
</footer>
```

### Head

```html
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c1517" media="(prefers-color-scheme: dark)">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='4' fill='%230b6e86'/%3E%3Ctext x='16' y='23' font-family='Helvetica,Arial,sans-serif' font-weight='700' font-size='20' fill='%23fff' text-anchor='middle'%3EB%3C/text%3E%3C/svg%3E">
```

### History

- 2026-12-19: restyle 5bb50b1 ("looks much worse"), then home versions 3 to 5 (rejected as basic or childish).
- 2026-12-20: four canvas directions, then a whole-site redesign with picture chips in a big sentence
  ("only a little better"), then four working prototypes after award-winning sites. The owner chose
  Glass with the globe; Glass now runs the 7 main pages.
