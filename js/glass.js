/* Glass: shared behaviour for the main pages. The globe lives in js/globe.js. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const slug = p => p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ext = 'target="_blank" rel="noopener noreferrer"';

  // ---------- Header and phone menu ----------
  const here = location.pathname.split('/').pop() || 'index.html';
  $$('[data-nav] a').forEach(a => { if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'page'); });
  const sheet = $('#sheet');
  const setSheet = open => {
    sheet.classList.toggle('on', open); document.body.classList.toggle('locked', open);
    $$('.menu-btn').forEach(b => b.setAttribute('aria-expanded', String(open)));
    sheet.inert = !open;
    if (open) $('nav a', sheet).focus(); else $('.top .menu-btn')?.focus();
  };
  if (sheet) {
    sheet.inert = true;
    $$('.menu-btn').forEach(b => b.addEventListener('click', () => setSheet(!sheet.classList.contains('on'))));
    addEventListener('keydown', e => { if (e.key === 'Escape' && sheet.classList.contains('on')) setSheet(false); });
    $$('a', sheet).forEach(a => a.addEventListener('click', () => setSheet(false)));
  }

  // ---------- Blocks come into focus as they enter the screen ----------
  const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  const watch = root => $$('.up', root).forEach(el => io.observe(el));
  watch(document);

  // ---------- Scroll-linked parts ----------
  const tasks = [];
  const run = () => tasks.forEach(f => f());
  addEventListener('scroll', run, { passive: true });
  addEventListener('resize', run);
  const prog = el => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight)); };

  // Words that come into focus: inside a sticky .focus section, or as the text moves up the screen
  $$('[data-focus]').forEach(el => {
    el.innerHTML = el.textContent.trim().split(/\s+/).map(w => `<span>${esc(w)}</span>`).join(' ');
    const words = $$('span', el), box = el.closest('.focus');
    tasks.push(() => {
      let p = 1;
      if (!calm) {
        if (box) p = prog(box);
        else { const r = el.getBoundingClientRect(); p = clamp((innerHeight * .92 - r.top) / (r.height + innerHeight * .42)); }
      }
      words.forEach((w, i) => w.classList.toggle('on', i / words.length < p * 1.12));
    });
  });

  // A photo window that opens to the whole screen
  $$('.zoom').forEach(z => {
    const st = $('.zoom-stage', z);
    tasks.push(() => {
      const p = calm ? 1 : prog(z), k = Math.min(1, p * 1.4), side = innerWidth <= 760 ? 16 : 34;
      st.style.setProperty('--c', `${(1 - k) * 30}% ${(1 - k) * side}%`);
      st.style.setProperty('--o', String(calm ? 1 : clamp((p - .5) * 3)));
    });
  });
  run();

  // ---------- Projects (data/projects.json) ----------
  const projectsWanted = $('#ring') || $('#projects') || $('#pindex');
  if (projectsWanted) fetch('data/projects.json').then(r => r.json()).then(all => {
    const list = all.filter(p => p.featured);
    const platforms = p => (p.kind || '').split('·').slice(1).join('·').trim();

    const ring = $('#ring');
    if (ring) {
      ring.innerHTML = list.map(p => `<a class="card" href="projects.html#${slug(p)}" style="--c:${esc(p.cardColor || p.color)}"><img src="${esc(p.icon)}" alt="" width="76" height="76"><div><h3>${esc(p.name)}</h3><p>${esc(p.tagline)}</p><small>${esc(p.kind)}</small></div></a>`).join('');
      const cards = $$('.card', ring), STEP = 16, n = cards.length, wheel = ring.closest('.wheel');
      const spinTo = t => { const spin = (n - 1) * STEP * t - ((n - 1) * STEP) / 2; cards.forEach((c, i) => { c.style.transform = `rotate(${i * STEP - (n - 1) * STEP / 2 - spin}deg)`; }); };
      tasks.push(() => spinTo(calm ? .5 : prog(wheel)));
      // Put the front card just below the title and its link, and shrink the wheel on short screens
      const stage = ring.parentElement, title = $('.wheel-title', stage);
      const place = () => {
        const R = -parseFloat(getComputedStyle(cards[0]).top) || 1180, Hc = cards[0].offsetHeight || 440;
        const T = title.offsetTop + title.offsetHeight + Math.max(24, innerHeight * .04);
        const k = clamp((stage.clientHeight - 20 - T) / Hc, .55, 1);
        ring.style.top = `${T + R * k}px`; ring.style.transform = `scale(${k})`;
      };
      place(); addEventListener('resize', place); document.fonts?.ready.then(place);
      // Keyboard users: bring the focused card to the front
      cards.forEach((c, i) => c.addEventListener('focus', () => {
        const target = wheel.offsetTop + (wheel.offsetHeight - innerHeight) * (i / Math.max(1, n - 1));
        scrollTo({ top: target, behavior: calm ? 'auto' : 'smooth' });
      }));
      run();
    }

    const pindex = $('#pindex');
    if (pindex) pindex.innerHTML = list.map(p => `<a href="#${slug(p)}"><img src="${esc(p.icon)}" alt="" width="64" height="64">${esc(p.name)}</a>`).join('');

    const pr = $('#projects');
    if (pr) {
      pr.innerHTML = list.map(p => {
        const shots = p.gallery || [], wide = shots.length && p.homeScreen === false;
        return `
        <article class="proj" id="${slug(p)}" style="--c:${esc(p.color)}">
          <div class="proj-text up">
            <img class="icon" src="${esc(p.icon)}" alt="" width="84" height="84">
            <h2>${esc(p.name)}</h2>
            <p class="proj-meta">${esc([p.kind, p.year].filter(Boolean).join(' · '))}</p>
            <p class="proj-tag">${esc(p.tagline)}</p>
            <p class="proj-d">${esc(p.description)}</p>
            ${(p.highlights || []).length ? `<ul class="hl">${p.highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
            ${(p.tags || []).length ? `<p class="made">Made with ${p.tags.map(esc).join(', ')}.</p>` : ''}
            ${(p.links || []).length ? `<p class="btns">${p.links.map((l, i) => `<a class="pill${i ? ' ghost' : ''}" href="${esc(l.url)}" ${ext}>${esc(l.label)}</a>`).join('')}</p>` : ''}
          </div>
          <div class="proj-media up">
            <img class="banner" src="${esc(p.image)}" alt="${esc(p.imageAlt)}" loading="lazy"${p.imagePosition ? ` style="object-position:${esc(p.imagePosition)}"` : ''}>
            ${shots.length ? `<div class="strip${wide ? ' wide' : ''}">${shots.map(g => `<img src="${esc(g.src)}" alt="${esc(g.alt)}" loading="lazy" ${wide ? 'width="1200" height="750"' : 'width="414" height="900"'}>`).join('')}</div>` : ''}
          </div>
        </article>`;
      }).join('');
      const earlier = all.filter(p => !p.featured);
      if (earlier.length) {
        pr.insertAdjacentHTML('beforeend', `
        <section class="sec" aria-labelledby="earlier-h"><div class="sec-top up"><h2 id="earlier-h">Earlier work</h2></div>
          <div class="ways" style="margin-top: 0">${earlier.map(p => { const l = (p.links || [])[0]; return `<a href="${esc(l ? l.url : '#')}" ${l ? ext : ''}><b>${esc(p.name)}</b><span>${esc(p.tagline || p.kind || '')}</span></a>`; }).join('')}</div>
        </section>`);
      }
      watch(pr);
      if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) requestAnimationFrame(() => t.scrollIntoView()); }
    }
  });

  // ---------- Photographs (data/photos.json) ----------
  const capOf = (ph, file) => (typeof ph === 'object' && ph.caption) || file.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const photosWanted = $('#ycards') || $('#gallery') || $('[data-photo-count]');
  if (photosWanted) fetch('data/photos.json').then(r => r.json()).then(data => {
    const years = data.map(a => ({
      name: a.name,
      photos: a.photos.map(ph => { const file = typeof ph === 'string' ? ph : ph.file; return { file, caption: capOf(ph, file), year: a.name, thumb: `images/${a.directory}/thumbnails/${file}`, full: `images/${a.directory}/${file}` }; }),
    }));
    const all = years.flatMap(y => y.photos);
    $$('[data-photo-count]').forEach(el => { el.textContent = String(all.length); });
    const named = years.map(y => y.name).filter(n => /^\d{4}$/.test(n)).sort();
    if (named.length) $$('[data-photo-range]').forEach(el => { el.textContent = `${named[0]} to ${named[named.length - 1]}`; });

    // Home: one card per year
    const yc = $('#ycards');
    if (yc) {
      yc.innerHTML = years.map(y => `
        <a class="ycard up" href="photography.html#y${y.name}" aria-label="${y.name}: ${y.photos.length} photographs">
          <div class="stack">${y.photos.slice(0, 3).map((p, i) => `<img src="${esc(p.thumb)}" data-full="${esc(p.full)}" alt="${i ? '' : esc(p.caption)}" loading="lazy">`).join('')}</div>
          <div class="ycard-t"><b>${y.name}</b><span>${y.photos.length} photographs</span></div>
        </a>`).join('');
      watch(yc);
    }

    // Photography page: every photo, grouped by year, with a year bar that follows the scroll
    const gal = $('#gallery'), nav = $('#years-nav');
    if (gal) {
      gal.innerHTML = years.map(y => `
        <section class="year" id="y${y.name}" aria-labelledby="h${y.name}">
          <div class="year-head up"><h2 id="h${y.name}">${y.name}</h2><span>${y.photos.length} photographs</span></div>
          <div class="grid">${y.photos.map(p => `<figure class="ph up"><button type="button" data-i="${all.indexOf(p)}" aria-label="Open ${esc(p.caption)}"><img src="${esc(p.thumb)}" data-full="${esc(p.full)}" alt="${esc(p.caption)}" loading="lazy"></button><figcaption>${esc(p.caption)}</figcaption></figure>`).join('')}</div>
        </section>`).join('');
      watch(gal);
      if (nav) {
        nav.insertAdjacentHTML('afterbegin', years.map(y => `<a href="#y${y.name}">${y.name}</a>`).join(''));
        const bar = $('.bar', nav), links = $$('a', nav);
        const mark = name => {
          links.forEach(a => a.setAttribute('aria-current', String(a.getAttribute('href') === `#y${name}`)));
          const on = links.find(a => a.getAttribute('aria-current') === 'true'); if (!on) return;
          bar.style.setProperty('--x', on.offsetLeft + 'px'); bar.style.setProperty('--w', on.offsetWidth + 'px');
          const l = on.offsetLeft - 24, r = on.offsetLeft + on.offsetWidth + 24;
          if (l < nav.scrollLeft || r > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = Math.max(0, l);
        };
        const spy = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) mark(en.target.id.slice(1)); }), { rootMargin: '-35% 0px -60% 0px' });
        $$('.year', gal).forEach(s => spy.observe(s));
        mark(years[0].name);
        addEventListener('resize', () => mark(($('a[aria-current="true"]', nav) || links[0]).getAttribute('href').slice(2)));
        document.fonts?.ready.then(() => mark(($('a[aria-current="true"]', nav) || links[0]).getAttribute('href').slice(2)));
      }
      if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) requestAnimationFrame(() => t.scrollIntoView()); }
      lightbox(all, gal);
    }
  });

  // ---------- Photo viewer: the photo grows out of its tile ----------
  function lightbox(list, root) {
    const lb = $('#lb'); if (!lb) return;
    const img = $('img', lb), cap = $('figcaption', lb);
    let cur = 0, opener = null;
    const show = (i, tile) => {
      cur = (i + list.length) % list.length; const p = list[cur];
      img.src = p.thumb; img.alt = p.caption; cap.textContent = `${p.caption} · ${p.year} · ${cur + 1} of ${list.length}`;
      const full = new Image(); full.onload = () => { if (list[cur] === p) img.src = p.full; }; full.src = p.full;
      if (!tile || calm) return;
      img.decode().catch(() => {}).then(() => {
        const r = tile.getBoundingClientRect(), f = img.getBoundingClientRect(); if (!f.width) return;
        const s = Math.max(r.width / f.width, r.height / f.height);
        const dx = (r.left + r.width / 2) - (f.left + f.width / 2), dy = (r.top + r.height / 2) - (f.top + f.height / 2);
        const iv = Math.max(0, (f.height - r.height / s) / 2), ih = Math.max(0, (f.width - r.width / s) / 2);
        img.animate([
          { transform: `translate(${dx}px, ${dy}px) scale(${s})`, clipPath: `inset(${iv}px ${ih}px round ${22 / s}px)` },
          { transform: 'none', clipPath: 'inset(0px 0px round 6px)' },
        ], { duration: 750, easing: 'cubic-bezier(.16,1,.3,1)' });
      });
    };
    const close = () => { lb.classList.remove('on'); document.body.classList.remove('locked'); lb.inert = true; opener?.focus(); };
    lb.inert = true;
    root.addEventListener('click', e => {
      const b = e.target.closest('button[data-i]'); if (!b) return;
      opener = b; lb.inert = false; lb.classList.add('on'); document.body.classList.add('locked');
      show(+b.dataset.i, b); $('[data-lb="close"]', lb).focus();
    });
    lb.addEventListener('click', e => {
      const a = e.target.closest('[data-lb]');
      if (a?.dataset.lb === 'close' || e.target === lb) close();
      if (a?.dataset.lb === 'prev') show(cur - 1);
      if (a?.dataset.lb === 'next') show(cur + 1);
    });
    addEventListener('keydown', e => {
      if (!lb.classList.contains('on')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') show(cur + 1);
      if (e.key === 'ArrowLeft') show(cur - 1);
    });
  }

  // A missing thumbnail falls back to the full-size file
  document.addEventListener('error', e => { const t = e.target; if (t.tagName === 'IMG' && t.dataset.full && t.src.indexOf(t.dataset.full) < 0) t.src = t.dataset.full; }, true);

  // ---------- Copy the email address ----------
  $$('[data-copy]').forEach(b => b.addEventListener('click', async () => {
    const out = $('#copy-status');
    try { await navigator.clipboard.writeText(b.dataset.copy); if (out) out.textContent = 'Copied.'; }
    catch { if (out) out.textContent = 'Copy failed. Select the address above.'; }
  }));
})();
