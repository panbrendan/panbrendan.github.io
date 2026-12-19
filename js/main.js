// The site used to have a light/dark switch. It now follows the system setting,
// so drop any choice that an older visit saved (the viz pages still read it).
try { localStorage.removeItem('theme'); } catch (e) {}

// Mark the current page in the nav
const currentPage = window.location.pathname.split('/').pop() || 'index.html';
document.querySelectorAll('.nav-links a').forEach(a => {
  if (a.getAttribute('href') === currentPage) {
    a.classList.add('active');
    a.setAttribute('aria-current', 'page');
  }
});

// Menu button on small screens
const toggle = document.getElementById('nav-toggle');
const navLinks = document.getElementById('nav-links');

if (toggle && navLinks) {
  const setMenu = open => {
    navLinks.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', open);
  };
  toggle.addEventListener('click', () => setMenu(!navLinks.classList.contains('open')));
  navLinks.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && navLinks.classList.contains('open')) { setMenu(false); toggle.focus(); }
  });
}

// Projects: rendered from data/projects.json on the home and projects pages
const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ext = 'target="_blank" rel="noopener noreferrer"';
const imgPos = p => p.imagePosition ? ` style="object-position:${esc(p.imagePosition)}"` : '';
const metaLine = p => [p.kind, p.year].filter(Boolean).map(esc).join(' &middot; ');
const slug = p => p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const icon = (p, cls, size) => p.icon
  ? `<img class="${cls}" src="${esc(p.icon)}" alt="" width="${size}" height="${size}" loading="lazy">`
  : '';
const madeWith = tags => tags && tags.length
  ? `<p class="project-tags">Made with ${tags.map(esc).join(', ')}.</p>`
  : '';

// Home: one row per app. The name opens its write-up, the link opens the store.
function appRow(p) {
  const link = p.links[0];
  return `
    <li class="app-row">
      ${icon(p, 'app-icon', 56)}
      <div>
        <h3><a class="plain-link" href="projects.html#${slug(p)}">${esc(p.name)}</a></h3>
        <p class="app-tagline">${esc(p.tagline)}</p>
        <p class="app-meta"><span>${esc(p.kind)}</span>${link ? `<a href="${esc(link.url)}" ${ext}>${esc(link.label)}</a>` : ''}</p>
      </div>
    </li>`;
}

function indexLink(p) {
  return `<a href="#${slug(p)}">${icon(p, 'chip-icon', 24)}${esc(p.name)}</a>`;
}

function projectRow(p) {
  const gallery = (p.gallery || []).length
    ? `<div class="project-gallery">${p.gallery.map(g =>
        `<img src="${esc(g.src)}" alt="${esc(g.alt)}" loading="lazy">`).join('')}</div>`
    : '';
  const links = p.links.length
    ? `<p class="project-links">${p.links.map(l =>
        `<a href="${esc(l.url)}" ${ext}>${esc(l.label)}</a>`).join('')}</p>`
    : '<p class="project-note">Links coming soon.</p>';
  const highlights = (p.highlights || []).length
    ? `<ul class="project-list">${p.highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul>`
    : '';

  return `
    <article class="project" id="${slug(p)}">
      <header class="project-head">
        ${icon(p, 'project-icon', 64)}
        <div>
          <h2>${esc(p.name)}</h2>
          <p class="project-meta">${metaLine(p)}</p>
        </div>
      </header>
      <div class="project-text">
        <p class="project-tagline">${esc(p.tagline)}</p>
        <p class="project-desc">${esc(p.description)}</p>
        ${highlights}
        ${madeWith(p.tags)}
        ${links}
      </div>
      <div class="project-media">
        <div class="project-hero"><img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" loading="lazy"${imgPos(p)}></div>
        ${gallery}
      </div>
    </article>`;
}

function minorRow(p) {
  const link = p.links[0];
  const name = link ? `<a class="plain-link" href="${esc(link.url)}" ${ext}>${esc(p.name)}</a>` : esc(p.name);
  return `
    <article class="minor">
      <h3>${name}</h3>
      <p class="project-meta">${metaLine(p)}</p>
      <p>${esc(p.description)}</p>
      ${madeWith(p.tags)}
    </article>`;
}

const appList = document.getElementById('app-grid');
const indexEl = document.getElementById('app-index');
const projectsEl = document.getElementById('project-features');
const minorEl = document.getElementById('project-minor');

if (appList || projectsEl) {
  fetch('data/projects.json')
    .then(r => r.json())
    .then(projects => {
      const featured = projects.filter(p => p.featured);
      const rest = projects.filter(p => !p.featured);
      if (appList) appList.innerHTML = featured.map(appRow).join('');
      if (indexEl) indexEl.innerHTML = featured.map(indexLink).join('');
      if (projectsEl) {
        projectsEl.innerHTML = featured.map(projectRow).join('');
        // Content arrives after load, so honour a #project link once it exists
        const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (target) target.scrollIntoView();
      }
      // The earlier-work section only shows when there are non-featured projects
      if (minorEl) {
        if (rest.length) minorEl.innerHTML = rest.map(minorRow).join('');
        else minorEl.closest('section').remove();
      }
    })
    .catch(console.error);
}
