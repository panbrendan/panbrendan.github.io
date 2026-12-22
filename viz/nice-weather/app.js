/* Nice Weather Finder
   Data: data/cities.json (built by build/04_build.py) and data/world.json (Natural Earth).
   Everything runs in the browser; the only requests are this folder's files. */
(() => {
  'use strict';

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MON = MONTHS.map(m => m.slice(0, 3));
  const BIN_NAMES = ['Poor', 'Fair', 'Good', 'Great', 'Ideal'];
  const BIN_RANGES = ['under 40', '40–59', '60–74', '75–89', '90+'];
  const GOOD = 75; // a "best month" scores this or more
  const IAD = { id: 0, name: 'Washington Dulles (IAD)', short: 'Washington Dulles', lat: 38.9445, lon: -77.4558 };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 640px)');
  const oneColumn = matchMedia('(max-width: 900px)'); // the map and the city panel stack below this width

  const PRESETS = { cool: [55, 70], mild: [65, 80], warm: [75, 88], hot: [85, 95] };
  const DEFAULTS = { m: new Date().getMonth(), u: 'f', rm: 'days', dl: 0, reg: '', fl: 0, home: 0, city: null, two: false, ed: 0 };
  // one traveler's own settings; "Two of us" mode keeps a second set
  const PDEF = u => ({ n: '', t: u === 'c' ? [18, 27] : [65, 80], rd: 8, ra: u === 'c' ? 75 : 3, dp: u === 'c' ? 16 : 60 });
  // slider limits per unit; the top step means "any"
  const LIM = {
    f: { t: [30, 105, 1], dp: [40, 76, 1], ra: [0, 12, 0.5] },
    c: { t: [-1, 41, 1], dp: [4, 25, 1], ra: [0, 300, 10] },
  };
  const RD_ANY = 21;

  const $ = id => document.getElementById(id);
  // same ?v= tag as this script, so a cached data file never meets a newer app.js
  const VER = (/[?&]v=([\w.-]+)/.exec(document.currentScript?.src || '') || [])[1] || '';
  const vq = VER ? `?v=${VER}` : '';
  const rainyDays = n => `${n} rainy day${n === 1 ? '' : 's'}`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let DATA = null, CITIES = [], BY_ID = new Map(), WORLD = null;
  const state = { ...DEFAULTS, p: [PDEF('f'), PDEF('f')] };
  const E = () => state.p[state.two ? state.ed : 0]; // the traveler the controls edit
  const nameOf = i => (state.p[i].n || '').trim() || (i ? 'B' : 'A');
  const copyP = (src, keepName) => ({ ...JSON.parse(JSON.stringify(src)), n: keepName });
  let scores = new Float32Array(0), bins = new Uint8Array(0), inFilter = new Uint8Array(0);
  let scoresA = new Float32Array(0), scoresB = new Float32Array(0);
  let listShown = 25;

  // ── units ─────────────────────────────────────────────
  const f2c = f => (f - 32) / 1.8;
  const c2f = c => c * 1.8 + 32;
  const toC = v => state.u === 'f' ? f2c(v) : v;
  const tShow = c => Math.round(state.u === 'f' ? c2f(c) : c);
  const deg = () => state.u === 'f' ? '°F' : '°C';
  const inch = mm => mm / 25.4;
  const fmtRain = mm => state.u === 'f'
    ? (inch(mm) < 0.95 ? inch(mm).toFixed(2).replace(/^0/, '') : inch(mm).toFixed(1)) + ' in'
    : Math.round(mm) + ' mm';
  const rainAnyAmt = (p = E()) => p.ra >= LIM[state.u].ra[1];
  const raMm = (p = E()) => state.u === 'f' ? p.ra * 25.4 : p.ra;
  const dewAny = (p = E()) => p.dp >= LIM[state.u].dp[1];
  const rainLimitText = p => state.rm === 'days'
    ? (p.rd >= RD_ANY ? 'any rain' : `≤ ${p.rd} rainy days`)
    : (rainAnyAmt(p) ? 'any rain' : `≤ ${state.u === 'f' ? p.ra + ' in' : p.ra + ' mm'} rain`);
  const prefText = p => [`highs ${p.t[0]}–${p.t[1]}${deg()}`, rainLimitText(p),
    dewAny(p) ? 'any humidity' : `dew point ≤ ${p.dp}${deg()}`].join(', ');
  const fmtKm = km => state.u === 'f'
    ? Math.round(km * 0.621371).toLocaleString('en-US') + ' mi'
    : Math.round(km).toLocaleString('en-US') + ' km';

  function dewWord(c) {
    const f = c2f(c);
    if (f < 50) return 'dry';
    if (f < 55) return 'comfortable';
    if (f < 60) return 'pleasant';
    if (f < 65) return 'a bit humid';
    if (f < 70) return 'muggy';
    return 'oppressive';
  }

  // ── geometry ──────────────────────────────────────────
  const RAD = Math.PI / 180;
  function haversine(a, b) {
    const dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const flightHours = km => 0.58 + km / 820;
  function fmtFlight(km) {
    if (km < 150) return 'nearby';
    const mins = Math.round(flightHours(km) * 60 / 5) * 5;
    const h = Math.floor(mins / 60), m = mins % 60;
    return `${h} h${m ? ` ${m} m` : ''}`;
  }

  // Hours from sunrise to sunset on the 15th of each month (sun's centre 0.833° below the horizon)
  function daylight(lat) {
    const out = [];
    const phi = lat * RAD;
    const doy = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];
    for (const n of doy) {
      const decl = 23.44 * RAD * Math.sin(2 * Math.PI * (284 + n) / 365);
      const cosw = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(decl)) / (Math.cos(phi) * Math.cos(decl));
      const w = cosw <= -1 ? Math.PI : cosw >= 1 ? 0 : Math.acos(cosw);
      out.push(24 * w / Math.PI);
    }
    return out;
  }
  const fmtHours = h => { const hh = Math.floor(h), mm = Math.round((h - hh) * 60); return mm === 60 ? `${hh + 1} h` : `${hh} h ${String(mm).padStart(2, '0')} m`; };

  // ── score ─────────────────────────────────────────────
  // Score = 100 - 9 per °C (5 per °F) the high is outside the range
  //             - 5 per rainy day over the limit (or 1 per 4 mm over)
  //             - 9 per °C (5 per °F) of dew point over the limit
  //             - 10 per hour of daylight under the minimum. Never below 0.
  function scoreParts(c, m, p = state.p[0]) {
    const hi = c.h[m] / 10;
    const lo = toC(p.t[0]), top = toC(p.t[1]);
    const parts = [];
    const tOut = Math.max(0, lo - hi, hi - top);
    if (tOut > 0) parts.push({ k: hi > top ? 'hot' : 'cold', pts: 9 * tOut, v: tOut });
    if (state.rm === 'days') {
      if (p.rd < RD_ANY) {
        const over = c.w[m] / 10 - p.rd;
        if (over > 0) parts.push({ k: 'rain', pts: 5 * over, v: over });
      }
    } else if (!rainAnyAmt(p)) {
      const over = c.pr[m] - raMm(p);
      if (over > 0) parts.push({ k: 'rainmm', pts: over / 4, v: over });
    }
    if (!dewAny(p)) {
      const over = c.d[m] / 10 - toC(p.dp);
      if (over > 0) parts.push({ k: 'dew', pts: 9 * over, v: over });
    }
    if (state.dl > 0) {
      const short = state.dl - c.day[m];
      if (short > 0) parts.push({ k: 'dark', pts: 10 * short, v: short });
    }
    const pen = parts.reduce((s, p) => s + p.pts, 0);
    return { s: Math.max(0, Math.round(100 - pen)), parts };
  }
  // Two of us: a place is only as good as it is for the less happy of the two
  function both(c, m) {
    const A = scoreParts(c, m, state.p[0]);
    if (!state.two) return { s: A.s, A, B: null };
    const B = scoreParts(c, m, state.p[1]);
    return { s: Math.min(A.s, B.s), A, B };
  }
  const score = (c, m) => both(c, m).s;
  const COMPLAINT = { hot: 'too hot', cold: 'too cool', rain: 'too rainy', rainmm: 'too rainy', dew: 'too muggy', dark: 'too dark' };
  function mood(i, r) {
    const who = nameOf(i);
    if (r.s >= 90) return `${who} would love it`;
    if (r.s >= 75) return `${who} would like it`;
    const worst = [...r.parts].sort((a, b) => b.pts - a.pts)[0];
    if (r.s >= 60) return `${who} would find it OK${worst ? `, a bit ${COMPLAINT[worst.k].replace('too ', '')}` : ''}`;
    return `${who} would find it ${worst ? COMPLAINT[worst.k] : 'not great'}`;
  }
  const moods = r => `${mood(0, r.A)}, ${mood(1, r.B)}`;
  const binOf = s => s >= 90 ? 4 : s >= 75 ? 3 : s >= 60 ? 2 : s >= 40 ? 1 : 0;
  // two-part marker: each traveler's own score
  const duo = (a, b) => `<span class="nw-duo" aria-label="${esc(`${nameOf(0)} ${a}, ${nameOf(1)} ${b}`)}"><span class="b${binOf(a)}">${esc(initial(0))} ${a}</span><span class="b${binOf(b)}">${esc(initial(1))} ${b}</span></span>`;
  const initial = i => nameOf(i).slice(0, 1).toUpperCase() === nameOf(1 - i).slice(0, 1).toUpperCase() ? (i ? 'B' : 'A') : nameOf(i).slice(0, 1).toUpperCase();

  function whyText(parts) {
    parts = parts.filter(p => Math.round(p.pts) > 0); // no "−0" penalties
    if (!parts.length) return 'Everything is inside your settings.';
    const u = deg();
    const v = x => { const d = state.u === 'f' ? x * 1.8 : x; return d < 9.95 ? (Math.round(d * 10) / 10) : Math.round(d); };
    return parts.sort((a, b) => b.pts - a.pts).map(p => {
      const pts = Math.round(p.pts);
      if (p.k === 'hot') return `−${pts} too warm (${v(p.v)}${u} over)`;
      if (p.k === 'cold') return `−${pts} too cool (${v(p.v)}${u} under)`;
      if (p.k === 'rain') return `−${pts} rain (${Math.round(p.v * 10) / 10} extra rainy days)`;
      if (p.k === 'rainmm') return `−${pts} rain (${fmtRain(p.v)} over)`;
      if (p.k === 'dew') return `−${pts} muggy (dew point ${v(p.v)}${u} over)`;
      return `−${pts} short days (${Math.round(p.v * 10) / 10} h under)`;
    }).join(' · ');
  }

  function bestMonths(c) {
    const s = MONTHS.map((_, m) => score(c, m));
    const good = s.map((v, m) => v >= GOOD ? m : -1).filter(m => m >= 0);
    return { s, good, top: s.indexOf(Math.max(...s)) };
  }

  function monthRanges(ms) {
    if (!ms.length) return '';
    if (ms.length === 12) return 'all year';
    const set = new Set(ms);
    // start each run at a month whose previous month is not in the set (handles Dec→Jan)
    const runs = [];
    for (const m of ms) {
      if (set.has((m + 11) % 12)) continue;
      let e = m;
      while (set.has((e + 1) % 12) && (e + 1) % 12 !== m) e = (e + 1) % 12;
      runs.push(m === e ? MON[m] : `${MON[m]}–${MON[e]}`);
    }
    return runs.join(', ');
  }

  // ── state <-> URL hash ────────────────────────────────
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    const num = (k, d) => { const v = parseFloat(p.get(k)); return Number.isFinite(v) ? v : d; };
    const u = p.get('u') === 'c' ? 'c' : 'f';
    const L = LIM[u];
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const person = (sfx, fallback) => {
      const d = fallback || PDEF(u);
      let t = (p.get('t' + sfx) || '').split('_').map(Number).filter(Number.isFinite);
      if (t.length !== 2 || t[0] > t[1]) t = [...d.t];
      return {
        n: (p.get(sfx === '2' ? 'nb' : 'na') || '').slice(0, 16),
        t: t.map(v => clamp(v, L.t[0], L.t[1])),
        rd: clamp(Math.round(num('rd' + sfx, d.rd)), 0, RD_ANY),
        ra: clamp(num('ra' + sfx, d.ra), L.ra[0], L.ra[1]),
        dp: clamp(num('dp' + sfx, d.dp), L.dp[0], L.dp[1]),
      };
    };
    const A = person('');
    const hasB = p.has('t2') || p.has('dp2') || p.has('rd2') || p.has('ra2');
    const B = hasB ? person('2') : { ...copyP(A, ''), n: (p.get('nb') || '').slice(0, 16) };
    const s = {
      m: Math.min(11, Math.max(0, Math.round(num('m', DEFAULTS.m + 1)) - 1)),
      u,
      p: [A, B],
      two: p.get('two') === '1',
      ed: p.get('ed') === '2' ? 1 : 0,
      rm: p.get('rm') === 'amt' ? 'amt' : 'days',
      dl: num('dl', 0),
      reg: p.get('reg') || '',
      fl: num('fl', 0),
      home: num('home', 0),
      city: p.has('city') ? num('city', null) : null,
    };
    if (!s.two) s.ed = 0;
    s.dl = Math.min(15, Math.max(0, Math.round(s.dl)));
    if (!DATA.regions[s.reg]) s.reg = '';
    if (![0, 3, 5, 8, 12].includes(s.fl)) s.fl = 0;
    if (s.home && !BY_ID.has(s.home)) s.home = 0;
    if (s.city !== null && !BY_ID.has(s.city)) s.city = null;
    return s;
  }

  let hashTimer = 0;
  function writeHash() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      const p = new URLSearchParams();
      p.set('m', state.m + 1);
      p.set('u', state.u);
      const put = (q, sfx) => {
        p.set('t' + sfx, q.t.join('_'));
        if (state.rm === 'amt') p.set('ra' + sfx, q.ra); else p.set('rd' + sfx, q.rd);
        p.set('dp' + sfx, q.dp);
      };
      if (state.rm === 'amt') p.set('rm', 'amt');
      put(state.p[0], '');
      if (state.two) {
        p.set('two', '1');
        put(state.p[1], '2');
        if (state.p[0].n.trim()) p.set('na', state.p[0].n.trim());
        if (state.p[1].n.trim()) p.set('nb', state.p[1].n.trim());
        if (state.ed) p.set('ed', '2');
      }
      if (state.dl) p.set('dl', state.dl);
      if (state.reg !== '') p.set('reg', state.reg);
      if (state.fl) p.set('fl', state.fl);
      if (state.home) p.set('home', state.home);
      if (state.city !== null) p.set('city', state.city);
      const h = '#' + p.toString();
      if (h !== location.hash) history.replaceState(null, '', h);
    }, 120);
  }

  // ── home & filters ────────────────────────────────────
  const homePoint = () => state.home ? BY_ID.get(state.home) : IAD;
  const homeName = () => state.home ? cityLabel(BY_ID.get(state.home)) : IAD.name;
  const cityLabel = c => c.a ? `${c.n}, ${c.a}` : c.n;
  const countryOf = c => DATA.countries[c.c] || c.c;

  function computeDistances() {
    const h = homePoint();
    for (const c of CITIES) c.km = haversine(h, c);
  }

  function computeScores() {
    const n = CITIES.length;
    if (scores.length !== n) {
      scores = new Float32Array(n); bins = new Uint8Array(n); inFilter = new Uint8Array(n);
      scoresA = new Float32Array(n); scoresB = new Float32Array(n);
    }
    const reg = state.reg === '' ? -1 : +state.reg;
    for (let i = 0; i < n; i++) {
      const c = CITIES[i];
      const r = both(c, state.m);
      const s = r.s;
      scores[i] = s;
      scoresA[i] = r.A.s;
      scoresB[i] = r.B ? r.B.s : r.A.s;
      bins[i] = binOf(s);
      inFilter[i] = (reg < 0 || c.r === reg) && (!state.fl || flightHours(c.km) <= state.fl) ? 1 : 0;
    }
  }

  function ranked() {
    const ps = state.two ? state.p : [state.p[0]];
    const mid = ps.reduce((a, q) => a + (toC(q.t[0]) + toC(q.t[1])) / 2, 0) / ps.length;
    const idx = [];
    for (let i = 0; i < CITIES.length; i++) if (inFilter[i]) idx.push(i);
    // ties: well-known travel destinations first, then the high nearest the middle of the range
    const off = i => Math.round(Math.abs(CITIES[i].h[state.m] / 10 - mid));
    idx.sort((a, b) => (scores[b] - scores[a]) || ((CITIES[b].t || 0) - (CITIES[a].t || 0)) ||
      (off(a) - off(b)) || (CITIES[b].p - CITIES[a].p));
    return idx;
  }

  // ── controls ──────────────────────────────────────────
  function buildMonths() {
    const wrap = $('months');
    wrap.innerHTML = MON.map((m, i) => `<button type="button" data-m="${i}" aria-label="${MONTHS[i]}" aria-pressed="false">${m}</button>`).join('');
    wrap.addEventListener('click', e => {
      const b = e.target.closest('button[data-m]');
      if (!b) return;
      stopPlay();
      setMonth(+b.dataset.m);
    });
    wrap.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      stopPlay();
      setMonth((state.m + (e.key === 'ArrowRight' ? 1 : 11)) % 12);
      wrap.querySelector(`[data-m="${state.m}"]`).focus();
    });
  }

  function setMonth(m) {
    state.m = m;
    update();
  }

  let playTimer = 0;
  function stopPlay() {
    if (!playTimer) return;
    clearInterval(playTimer);
    playTimer = 0;
    $('play').setAttribute('aria-pressed', 'false');
    $('play').setAttribute('aria-label', 'Play months January to December');
  }
  function startPlay() {
    if (state.m === 11) setMonth(0);
    $('play').setAttribute('aria-pressed', 'true');
    $('play').setAttribute('aria-label', 'Pause');
    playTimer = setInterval(() => {
      if (state.m >= 11) { stopPlay(); return; }
      setMonth(state.m + 1);
    }, reduceMotion.matches ? 1500 : 1000);
  }

  function syncControls() {
    const L = LIM[state.u];
    const q = E();
    const lo = $('t-lo'), hi = $('t-hi');
    for (const el of [lo, hi]) { el.min = L.t[0]; el.max = L.t[1]; el.step = L.t[2]; }
    lo.value = q.t[0]; hi.value = q.t[1];
    const span = L.t[1] - L.t[0];
    $('t-fill').style.left = `${(q.t[0] - L.t[0]) / span * 100}%`;
    $('t-fill').style.right = `${(L.t[1] - q.t[1]) / span * 100}%`;
    lo.setAttribute('aria-valuetext', `${q.t[0]}${deg()}`);
    hi.setAttribute('aria-valuetext', `${q.t[1]}${deg()}`);
    $('t-val').textContent = `${q.t[0]}–${q.t[1]}${deg()}`;
    document.querySelectorAll('[data-preset]').forEach(b => {
      const p = PRESETS[b.dataset.preset].map(v => state.u === 'f' ? v : Math.round(f2c(v)));
      b.setAttribute('aria-pressed', String(p[0] === q.t[0] && p[1] === q.t[1]));
    });

    const rain = $('rain');
    document.querySelectorAll('[data-rain]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.rain === state.rm)));
    if (state.rm === 'days') {
      rain.min = 0; rain.max = RD_ANY; rain.step = 1; rain.value = q.rd;
      const t = q.rd >= RD_ANY ? 'Any amount' : `${q.rd} rainy day${q.rd === 1 ? '' : 's'} a month`;
      $('rain-val').textContent = t;
      rain.setAttribute('aria-valuetext', t);
    } else {
      rain.min = L.ra[0]; rain.max = L.ra[1]; rain.step = L.ra[2]; rain.value = q.ra;
      const t = rainAnyAmt(q) ? 'Any amount' : `${state.u === 'f' ? q.ra + ' in' : q.ra + ' mm'} a month`;
      $('rain-val').textContent = t;
      rain.setAttribute('aria-valuetext', t);
    }
    fillRange(rain);

    const dew = $('dew');
    dew.min = L.dp[0]; dew.max = L.dp[1]; dew.step = L.dp[2]; dew.value = q.dp;
    const dt = dewAny(q) ? 'Any, even tropical' : `${q.dp}${deg()} (${dewWord(toC(q.dp))})`;
    $('dew-val').textContent = dt;
    dew.setAttribute('aria-valuetext', dt);
    fillRange(dew);

    const day = $('day');
    day.value = state.dl;
    const dlt = state.dl ? `${state.dl} hours` : 'No minimum';
    $('day-val').textContent = dlt;
    day.setAttribute('aria-valuetext', dlt);
    fillRange(day);

    document.querySelectorAll('[data-unit]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.unit === state.u)));
    $('months').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === state.m)));
    $('region').value = state.reg;
    $('flight').value = String(state.fl);
    $('home-btn').textContent = narrow.matches ? `Home: ${homeName()}` : homeName();
    $('home-btn').setAttribute('aria-label', `Home: ${homeName()}. Change`);

    // who: one traveler or two
    document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.mode === '2') === state.two)));
    $('who').hidden = !state.two;
    document.querySelectorAll('[data-who]').forEach(b => {
      const i = +b.dataset.who;
      b.setAttribute('aria-pressed', String(i === state.ed));
      b.setAttribute('aria-label', `Edit ${nameOf(i)}'s settings`);
      b.closest('.nw-tab').classList.toggle('is-on', i === state.ed);
    });
    ['name-a', 'name-b'].forEach((id, i) => { if (document.activeElement !== $(id)) $(id).value = state.p[i].n; });
    $('copy-ab').textContent = `Copy ${nameOf(0)}'s settings to ${nameOf(1)}`;
    $('prefs').classList.toggle('is-two', state.two);

    // summary and formula
    const dayS = state.dl ? ` · ≥ ${state.dl} h daylight` : '';
    $('prefs-sum').textContent = state.two
      ? `${nameOf(0)}: ${prefText(state.p[0])} · ${nameOf(1)}: ${prefText(state.p[1])}${dayS}`
      : `${prefText(state.p[0])}${dayS}`;
    const per = state.u === 'f' ? '5 per °F' : '9 per °C';
    const rainF = state.rm === 'days'
      ? (q.rd >= RD_ANY ? '' : ` − <b>5 per rainy day</b> over ${q.rd}`)
      : (rainAnyAmt(q) ? '' : ` − <b>1 per 4 mm</b>${state.u === 'f' ? ' (0.16 in)' : ''} of rain over ${state.u === 'f' ? q.ra + ' in' : q.ra + ' mm'}`);
    const dewF = dewAny(q) ? '' : ` − <b>${per}</b> of dew point over ${q.dp}${deg()}`;
    const dayF = state.dl ? ` − <b>10 per hour</b> of daylight under ${state.dl} h` : '';
    const who = state.two ? `<b>${esc(nameOf(state.ed))}'s score</b>` : '<b>Score</b>';
    const f = `${who} = 100 − <b>${per}</b> the high is outside ${q.t[0]}–${q.t[1]}${deg()}${rainF}${dewF}${dayF}. Never below 0.` +
      (state.two ? ` <b>Together</b> = the lower of ${esc(nameOf(0))}'s and ${esc(nameOf(1))}'s scores, so a place only counts if it suits you both.` : '');
    $('formula').innerHTML = f;
    $('formula-about').innerHTML = f;
  }

  // the ink part of a slider's track, drawn by a sibling element
  function fillRange(el) {
    const p = (el.value - el.min) / (el.max - el.min) * 100;
    const fill = el.parentElement.querySelector('.nw-range-fill');
    if (fill) fill.style.width = `${p}%`;
  }

  let unitMemo = null; // undo rounding when toggling straight back
  let bInit = false;   // B starts as a copy of A the first time "Two of us" is chosen
  function convertUnits(to) {
    if (to === state.u) return;
    const snap = () => JSON.stringify(state.p.map(q => [q.t, q.dp, q.ra]));
    if (unitMemo && unitMemo.to === to && unitMemo.after === snap()) {
      JSON.parse(unitMemo.before).forEach(([t, dp, ra], i) => Object.assign(state.p[i], { t, dp, ra }));
      state.u = to;
      unitMemo = null;
      return;
    }
    const before = snap(), from = state.u;
    const L = LIM[to];
    const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
    for (const q of state.p) {
      const anyDew = dewAny(q), anyAmt = rainAnyAmt(q);
      if (to === 'c') {
        q.t = q.t.map(v => clamp(Math.round(f2c(v)), L.t));
        q.dp = anyDew ? L.dp[1] : clamp(Math.round(f2c(q.dp)), L.dp);
        q.ra = anyAmt ? L.ra[1] : clamp(Math.round(q.ra * 25.4 / 10) * 10, L.ra);
      } else {
        q.t = q.t.map(v => clamp(Math.round(c2f(v)), L.t));
        q.dp = anyDew ? L.dp[1] : clamp(Math.round(c2f(q.dp)), L.dp);
        q.ra = anyAmt ? L.ra[1] : clamp(Math.round(q.ra / 25.4 * 2) / 2, L.ra);
      }
      if (q.t[0] > q.t[1]) q.t[1] = q.t[0];
    }
    state.u = to;
    unitMemo = { to: from, before, after: snap() };
  }

  function bindControls() {
    $('play').addEventListener('click', () => (playTimer ? stopPlay() : startPlay()));
    document.querySelectorAll('[data-unit]').forEach(b => b.addEventListener('click', () => { convertUnits(b.dataset.unit); update(); }));
    document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
      const p = PRESETS[b.dataset.preset];
      E().t = state.u === 'f' ? [...p] : p.map(v => Math.round(f2c(v)));
      update();
    }));
    const lo = $('t-lo'), hi = $('t-hi');
    lo.addEventListener('input', () => { const q = E(); q.t = [Math.min(+lo.value, q.t[1]), q.t[1]]; lo.value = q.t[0]; update(); });
    hi.addEventListener('input', () => { const q = E(); q.t = [q.t[0], Math.max(+hi.value, q.t[0])]; hi.value = q.t[1]; update(); });
    // keep the thumb you are about to grab on top when the two meet
    $('t-lo').parentElement.addEventListener('pointerdown', e => {
      const r = lo.getBoundingClientRect();
      const v = +lo.min + (e.clientX - r.left) / r.width * (lo.max - lo.min);
      const nearLo = Math.abs(v - E().t[0]) <= Math.abs(v - E().t[1]);
      lo.style.zIndex = nearLo ? 3 : 1; hi.style.zIndex = nearLo ? 1 : 3;
    });
    document.querySelectorAll('[data-rain]').forEach(b => b.addEventListener('click', () => { state.rm = b.dataset.rain; update(); }));
    $('rain').addEventListener('input', e => { if (state.rm === 'days') E().rd = +e.target.value; else E().ra = +e.target.value; update(); });
    $('dew').addEventListener('input', e => { E().dp = +e.target.value; update(); });
    // two travelers
    document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
      const two = b.dataset.mode === '2';
      if (two === state.two) return;
      if (two && !bInit) { state.p[1] = copyP(state.p[0], state.p[1].n); bInit = true; }
      state.two = two;
      if (!two) state.ed = 0;
      if (two) $('prefs').open = true;
      update();
    }));
    document.querySelectorAll('[data-who]').forEach(b => b.addEventListener('click', () => { state.ed = +b.dataset.who; update(); }));
    ['name-a', 'name-b'].forEach((id, i) => {
      $(id).addEventListener('focus', () => { if (state.ed !== i) { state.ed = i; update(); } });
      $(id).addEventListener('input', e => { state.p[i].n = e.target.value.slice(0, 16); update(); });
    });
    $('copy-ab').addEventListener('click', () => { state.p[1] = copyP(state.p[0], state.p[1].n); state.ed = 1; update(); });
    $('day').addEventListener('input', e => { state.dl = +e.target.value; update(); });
    $('region').addEventListener('change', e => { state.reg = e.target.value; listShown = 25; update(); zoomToRegion(); });
    $('flight').addEventListener('change', e => { state.fl = +e.target.value; listShown = 25; update(); });
    $('more').addEventListener('click', () => { listShown += 25; renderList(); });
    $('list').addEventListener('click', e => {
      const b = e.target.closest('[data-id]');
      if (b) selectCity(+b.dataset.id, { focus: true, from: b });
    });
    $('list').addEventListener('pointerover', e => {
      const b = e.target.closest('[data-id]');
      setHover(b ? BY_ID.get(+b.dataset.id) : null);
    });
    $('list').addEventListener('pointerleave', () => setHover(null));
    $('list').addEventListener('focusin', e => {
      const b = e.target.closest('[data-id]');
      if (b) setHover(BY_ID.get(+b.dataset.id));
    });
    $('list').addEventListener('focusout', () => setHover(null));
    window.addEventListener('hashchange', () => {
      Object.assign(state, readHash());
      computeDistances();
      update();
    });
  }

  // ── search (combobox) ─────────────────────────────────
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function findCities(q, n = 8) {
    q = norm(q);
    if (!q) return [];
    const hits = [];
    for (const c of CITIES) {
      const name = c._n || (c._n = norm(c.n));
      const country = c._c || (c._c = norm(countryOf(c)));
      let rank = -1;
      if (name.startsWith(q)) rank = 0;
      else if (name.includes(' ' + q)) rank = 1;
      else if (name.includes(q)) rank = 2;
      else if (country.startsWith(q)) rank = 3;
      if (rank >= 0) hits.push([rank, -c.p, c]);
    }
    hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return hits.slice(0, n).map(h => h[2]);
  }

  function combobox(input, list, onPick, { keepOpen = false } = {}) {
    let items = [], active = -1;
    const close = () => { if (!keepOpen) list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
    const render = () => {
      items = findCities(input.value);
      if (!input.value.trim()) { list.innerHTML = ''; close(); return; }
      list.innerHTML = items.length
        ? items.map((c, i) => `<li id="${list.id}-${i}" role="option" aria-selected="false" data-id="${c.i}"><span>${esc(cityLabel(c))}</span><small>${esc(countryOf(c))}</small></li>`).join('')
        : '<li class="nw-empty" role="option" aria-disabled="true">No city by that name in the data</li>';
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      active = -1;
    };
    const setActive = i => {
      const lis = list.querySelectorAll('li[data-id]');
      if (!lis.length) return;
      active = (i + lis.length) % lis.length;
      lis.forEach((li, j) => li.setAttribute('aria-selected', String(j === active)));
      input.setAttribute('aria-activedescendant', lis[active].id);
      lis[active].scrollIntoView({ block: 'nearest' });
    };
    input.addEventListener('input', render);
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) render(); setActive(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
      else if (e.key === 'Enter') {
        const lis = list.querySelectorAll('li[data-id]');
        const li = lis[active >= 0 ? active : 0];
        if (li) { e.preventDefault(); pick(+li.dataset.id); }
      } else if (e.key === 'Escape') { if (!list.hidden && list.innerHTML) { e.preventDefault(); close(); } }
    });
    list.addEventListener('pointerdown', e => e.preventDefault()); // keep focus in the input
    list.addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) pick(+li.dataset.id); });
    input.addEventListener('blur', () => setTimeout(close, 120));
    function pick(id) { close(); onPick(id); }
    return { close };
  }

  function bindSearch() {
    const input = $('search');
    combobox(input, $('search-list'), id => {
      input.value = '';
      stopPlay();
      selectCity(id, { focus: true, scroll: true, zoom: true });
    });

    const pop = $('home-pop'), btn = $('home-btn'), hs = $('home-search');
    const open = v => {
      pop.hidden = !v;
      btn.setAttribute('aria-expanded', String(v));
      if (v) { hs.value = ''; $('home-list').innerHTML = ''; hs.focus(); }
    };
    btn.addEventListener('click', () => open(pop.hidden));
    combobox(hs, $('home-list'), id => { setHome(id); open(false); btn.focus(); }, { keepOpen: true });
    $('home-reset').addEventListener('click', () => { setHome(0); open(false); btn.focus(); });
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') { open(false); btn.focus(); } });
    document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) open(false); });
  }

  function setHome(id) {
    state.home = id;
    computeDistances();
    listShown = 25;
    update();
  }

  // ── map ───────────────────────────────────────────────
  const map = { w: 0, h: 0, proj: null, path: null, svg: null, gLand: null, gDots: null, gMarks: null, gLabels: null, zoom: null, t: d3.zoomIdentity, delaunay: null, pts: [] };

  function initMap() {
    const svg = d3.select('#map-svg');
    map.svg = svg;
    map.gLand = svg.append('g').attr('class', 'nw-land');
    map.gDots = svg.append('g').attr('class', 'nw-dots');
    map.gMarks = svg.append('g').attr('class', 'nw-marks');
    map.gLabels = svg.append('g').attr('class', 'nw-labels');
    map.land = topojson.feature(WORLD, WORLD.objects.countries);

    map.zoom = d3.zoom()
      .scaleExtent([1, 12])
      .filter(ev => {
        if (ev.type === 'wheel') return ev.ctrlKey || ev.metaKey;
        if (ev.type.startsWith('touch')) return ev.touches && ev.touches.length >= 2;
        return !ev.button;
      })
      .on('start', ev => { if (ev.sourceEvent && ev.sourceEvent.type === 'mousedown') svg.classed('grabbing', true); })
      .on('zoom', ev => {
        // One transform for every layer: the land group takes it as an SVG transform (borders keep
        // their width through vector-effect), and dots, rings and labels are placed with the same
        // transform in screen space, so their size and text stay readable at any zoom.
        map.t = ev.transform;
        map.gLand.attr('transform', map.t.toString());
        placeDots(); placeMarks(); placeLabels(); hideTip();
      })
      .on('end', () => svg.classed('grabbing', false));
    svg.call(map.zoom).on('dblclick.zoom', null);

    svg.on('wheel.hint', ev => { if (!ev.ctrlKey && !ev.metaKey) showHint(); }, { passive: true });
    svg.on('pointermove', onPointer).on('pointerleave', () => { if (!pinned) { hideTip(); setHover(null); } });
    svg.on('click', ev => {
      const i = nearest(ev);
      if (i >= 0) { stopPlay(); selectCity(CITIES[i].i, { scroll: narrow.matches }); }
    });
    $('zoom-in').addEventListener('click', () => svg.transition().duration(reduceMotion.matches ? 0 : 350).call(map.zoom.scaleBy, 1.8));
    $('zoom-out').addEventListener('click', () => svg.transition().duration(reduceMotion.matches ? 0 : 350).call(map.zoom.scaleBy, 1 / 1.8));
    $('zoom-reset').addEventListener('click', () => svg.transition().duration(reduceMotion.matches ? 0 : 450).call(map.zoom.transform, d3.zoomIdentity));

    sizeMap();
    let rt = 0;
    new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { if (Math.abs($('map').clientWidth - map.w) > 2) { sizeMap(); update(); } }, 120); }).observe($('map'));
  }

  let hintShown = false;
  function showHint() {
    if (hintShown) return;
    hintShown = true;
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    $('map-hint').textContent = `${mac ? '⌘' : 'Ctrl'} + scroll to zoom, or use the buttons. Drag to pan.`;
    setTimeout(() => { $('map-hint').textContent = ''; }, 4000);
  }

  function sizeMap() {
    const w = Math.max(280, $('map').clientWidth);
    const proj = d3.geoEqualEarth().rotate([-10, 0]).fitWidth(w - 16, map.land);
    const path = d3.geoPath(proj);
    const b = path.bounds(map.land);
    const h = Math.ceil(b[1][1] - b[0][1]) + 16;
    proj.translate([proj.translate()[0] + 8, proj.translate()[1] + 8 - b[0][1]]);
    map.w = w; map.h = h; map.proj = proj; map.path = d3.geoPath(proj);
    map.svg.attr('viewBox', `0 0 ${w} ${h}`).attr('width', w).attr('height', h);
    map.zoom.extent([[0, 0], [w, h]]).translateExtent([[0, 0], [w, h]]);
    map.gLand.attr('transform', null).selectAll('path').data(map.land.features).join('path').attr('d', map.path);
    map.pts = CITIES.map(c => proj([c.lon, c.lat]));
    map.r = w < 500 ? 2.6 : w < 900 ? 3.1 : 3.6;
    map.gDots.selectAll('circle').data(CITIES, c => c.i).join('circle');
    map.t = d3.zoomIdentity;
    map.svg.call(map.zoom.transform, d3.zoomIdentity);
  }

  function dotR(b, on) {
    const k = Math.pow(map.t.k, 0.45);
    const base = b === 0 ? map.r * 0.62 : b >= 3 ? map.r * 1.08 : map.r;
    return (on ? base : base * 0.8) * k;
  }

  function renderDots() {
    // draw poor matches first, best on top
    const order = CITIES.map((_, i) => i).sort((a, b) => (inFilter[a] - inFilter[b]) || (scores[a] - scores[b]));
    const rank = new Int32Array(CITIES.length);
    order.forEach((i, r) => { rank[i] = r; });
    map.gDots.selectAll('circle')
      .attr('class', c => `b${bins[c._idx]}${inFilter[c._idx] ? '' : ' off'}`)
      .sort((a, b) => rank[a._idx] - rank[b._idx]);
    placeDots();
    buildDelaunay();
  }

  function placeDots() {
    const t = map.t;
    map.gDots.selectAll('circle')
      .attr('cx', c => t.applyX(map.pts[c._idx][0]))
      .attr('cy', c => t.applyY(map.pts[c._idx][1]))
      .attr('r', c => dotR(bins[c._idx], inFilter[c._idx]));
  }

  function buildDelaunay() {
    map.live = [];
    for (let i = 0; i < CITIES.length; i++) if (inFilter[i]) map.live.push(i);
    if (!map.live.length) for (let i = 0; i < CITIES.length; i++) map.live.push(i);
    map.delaunay = d3.Delaunay.from(map.live, i => map.pts[i][0], i => map.pts[i][1]);
  }

  function nearest(ev) {
    if (!map.delaunay) return -1;
    const [mx, my] = d3.pointer(ev, map.svg.node());
    const [px, py] = map.t.invert([mx, my]);
    const j = map.delaunay.find(px, py);
    if (j < 0) return -1;
    const i = map.live[j];
    const d = Math.hypot(map.t.applyX(map.pts[i][0]) - mx, map.t.applyY(map.pts[i][1]) - my);
    return d <= (ev.pointerType === 'touch' ? 26 : 18) ? i : -1;
  }

  let hoverCity = null, pinned = false;
  function onPointer(ev) {
    const i = nearest(ev);
    if (i < 0) { hideTip(); setHover(null); map.svg.style('cursor', null); return; }
    map.svg.style('cursor', 'pointer');
    setHover(CITIES[i]);
    showTip(CITIES[i], ev.clientX, ev.clientY);
  }

  function setHover(c) {
    if (hoverCity === c) return;
    hoverCity = c;
    placeMarks();
  }

  function showTip(c, x, y) {
    const tip = $('tip');
    const r = both(c, state.m);
    const s = r.s, parts = r.A.parts;
    const b = binOf(s);
    tip.innerHTML = `
      <div class="t-score"><span class="nw-badge b${b}">${s}</span><small>${BIN_NAMES[b]} in ${MONTHS[state.m]}${r.B ? ' for both' : ''}</small></div>
      <div class="t-name">${esc(cityLabel(c))}</div>
      <div class="t-where">${esc(countryOf(c))}</div>
      <div class="t-row">High ${tShow(c.h[state.m] / 10)}° · low ${tShow(c.l[state.m] / 10)}°${deg().slice(1)} · ${rainyDays(Math.round(c.w[state.m] / 10))}</div>
      <div class="t-row">Dew point ${tShow(c.d[state.m] / 10)}° (${dewWord(c.d[state.m] / 10)}) · ✈ ${fmtFlight(c.km)}</div>
      ${r.B ? `<div class="t-row">${duo(r.A.s, r.B.s)}</div><div class="t-why">${esc(moods(r))}</div>`
        : `<div class="t-why">${esc(whyText(parts))}</div>`}`;
    placeTip(x, y, 'right');
  }

  function placeTip(x, y, side) {
    const tip = $('tip');
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const W = document.documentElement.clientWidth, H = window.innerHeight;
    let lx = side === 'left' ? x - tw - 14 : x + 14;
    if (lx + tw > W - 6) lx = x - tw - 14;
    if (lx < 6) lx = Math.min(W - tw - 6, x + 14);
    let ly = side === 'left' ? y - th / 2 : y + 14;
    if (ly + th > H - 6) ly = y - th - 14;
    tip.style.transform = `translate(${Math.max(6, lx)}px, ${Math.max(6, ly)}px)`;
  }
  function hideTip() { $('tip').hidden = true; }

  function placeMarks() {
    const t = map.t;
    const marks = [];
    const sel = state.city !== null ? BY_ID.get(state.city) : null;
    if (sel) marks.push({ c: sel, cls: 'sel' });
    if (hoverCity && hoverCity !== sel) marks.push({ c: hoverCity, cls: 'hov' });
    map.gMarks.selectAll('circle').data(marks, d => d.cls).join('circle')
      .attr('class', d => d.cls)
      .attr('cx', d => t.applyX(map.pts[d.c._idx][0]))
      .attr('cy', d => t.applyY(map.pts[d.c._idx][1]))
      .attr('r', d => dotR(bins[d.c._idx], 1) + 4);
    const h = homePoint();
    const hp = map.proj([h.lon, h.lat]);
    map.gMarks.selectAll('rect.home').data([hp]).join('rect')
      .attr('class', 'home')
      .attr('width', 9).attr('height', 9)
      .attr('transform', p => `translate(${t.applyX(p[0])},${t.applyY(p[1])}) rotate(45) translate(-4.5,-4.5)`);
  }

  function placeLabels() {
    const t = map.t;
    const want = [];
    const sel = state.city !== null ? BY_ID.get(state.city) : null;
    if (sel) want.push({ c: sel, text: sel.n, cls: '' });
    const h = homePoint();
    want.push({ c: h, text: 'Home', cls: 'home-l', home: true });
    const top = ranked().slice(0, 30);
    for (const i of top) if (CITIES[i] !== sel && scores[i] >= 60) want.push({ c: CITIES[i], text: CITIES[i].n, cls: '' });
    const max = (map.w < 600 ? 4 : 9) + (sel ? 1 : 0) + 1;
    const boxes = [], placed = [];
    const pad = 3;
    const hit = (b, o) => b.x0 < o.x1 + pad && b.x1 > o.x0 - pad && b.y0 < o.y1 + pad && b.y1 > o.y0 - pad;
    const edge = narrow.matches ? 4 : 44; // on phones the zoom buttons sit under the map
    let own = null;
    const fits = b => b.x0 >= 2 && b.x1 <= map.w - edge && b.y0 >= 2 && b.y1 <= map.h - 2 &&
      !boxes.some(o => hit(b, o)) && !dotBoxes.some(o => o.c !== own && hit(b, o));
    // reserve the zoom buttons (desktop) and the dots of the top cities, so a label never sits on a dot
    if (!narrow.matches) boxes.push({ x0: map.w - 52, x1: map.w, y0: map.h - 120, y1: map.h });
    const dotBoxes = [];
    for (const i of top) {
      const q = map.pts[i];
      const dx = t.applyX(q[0]), dy = t.applyY(q[1]), rr = dotR(bins[i], 1) + 1;
      if (dx >= 0 && dx <= map.w && dy >= 0 && dy <= map.h) dotBoxes.push({ c: CITIES[i], x0: dx - rr, x1: dx + rr, y0: dy - rr, y1: dy + rr });
    }
    for (const w of want) {
      own = w.c;
      if (placed.length >= max) break;
      const p = w.home ? map.proj([w.c.lon, w.c.lat]) : map.pts[w.c._idx];
      const x = t.applyX(p[0]), y = t.applyY(p[1]);
      if (x < 0 || x > map.w || y < 0 || y > map.h) continue;
      const tw = w.text.length * 7.9 + 4, th = 15;
      const opts = [
        { x: x + 8, y: y + 5, anchor: 'start', b: { x0: x + 7, x1: x + 8 + tw, y0: y - 9, y1: y + 7 } },
        { x: x - 8, y: y + 5, anchor: 'end', b: { x0: x - 8 - tw, x1: x - 7, y0: y - 9, y1: y + 7 } },
        { x: x, y: y - 10, anchor: 'middle', b: { x0: x - tw / 2, x1: x + tw / 2, y0: y - 10 - th, y1: y - 7 } },
      ];
      const o = opts.find(o => fits(o.b));
      if (!o && !(w.c === sel)) continue;
      const use = o || opts[0];
      boxes.push(use.b);
      placed.push({ ...w, ...use, key: (w.home ? 'home' : w.c.i) });
    }
    map.gLabels.selectAll('text').data(placed, d => d.key).join('text')
      .attr('class', d => d.cls)
      .attr('x', d => d.x).attr('y', d => d.y)
      .attr('text-anchor', d => d.anchor)
      .text(d => d.text);
  }

  function zoomToRegion() {
    const dur = reduceMotion.matches ? 0 : 650;
    if (state.reg === '') { map.svg.transition().duration(dur).call(map.zoom.transform, d3.zoomIdentity); return; }
    const pts = [];
    CITIES.forEach((c, i) => { if (c.r === +state.reg) pts.push(map.pts[i]); });
    if (!pts.length) return;
    // fit the central 96% of the region's cities, so one far island does not shrink the view
    const xs = pts.map(p => p[0]).sort((a, b) => a - b), ys = pts.map(p => p[1]).sort((a, b) => a - b);
    const q = (a, f) => a[Math.min(a.length - 1, Math.max(0, Math.round(f * (a.length - 1))))];
    const x0 = q(xs, 0.02), x1 = q(xs, 0.98), y0 = q(ys, 0.02), y1 = q(ys, 0.98);
    const k = Math.min(8, 0.85 / Math.max((x1 - x0) / map.w, (y1 - y0) / map.h));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const tr = d3.zoomIdentity.translate(map.w / 2, map.h / 2).scale(Math.max(1, k)).translate(-cx, -cy);
    map.svg.transition().duration(dur).call(map.zoom.transform, tr);
  }

  function zoomToCity(c) {
    if (map.t.k >= 2.5) {
      const p = map.pts[c._idx];
      const x = map.t.applyX(p[0]), y = map.t.applyY(p[1]);
      if (x > 20 && x < map.w - 20 && y > 20 && y < map.h - 20) return;
    }
    const p = map.pts[c._idx];
    const k = Math.max(map.t.k, 3);
    const tr = d3.zoomIdentity.translate(map.w / 2, map.h / 2).scale(k).translate(-p[0], -p[1]);
    map.svg.transition().duration(reduceMotion.matches ? 0 : 650).call(map.zoom.transform, tr);
  }

  function renderLegend() {
    const counts = [0, 0, 0, 0, 0];
    let n = 0;
    for (let i = 0; i < CITIES.length; i++) if (inFilter[i]) { counts[bins[i]]++; n++; }
    $('legend').innerHTML = [4, 3, 2, 1, 0].map(b =>
      `<li><span class="sw" style="background:var(--nw-s${b})" aria-hidden="true"></span>${BIN_NAMES[b]} <span class="n">${BIN_RANGES[b]} · ${counts[b]}</span></li>`).join('');
    const good = counts[3] + counts[4];
    const where = state.reg === '' ? '' : ` in ${DATA.regions[state.reg]}`;
    $('map-title').innerHTML = `${good.toLocaleString('en-US')} ${good === 1 ? 'city scores' : 'cities score'} 75+ ${state.two ? 'for both of you ' : ''}in ${MONTHS[state.m]}${esc(where)}`;
    $('map-desc').textContent = `World map of ${n} cities colored by ${state.two ? 'the lower of the two travelers\' scores' : 'match score'} for ${MONTHS[state.m]}. ${counts[4]} ideal, ${counts[3]} great, ${counts[2]} good, ${counts[1]} fair and ${counts[0]} poor. The ranked list next to the map has the same cities.`;
    return { good, n };
  }

  // ── list ──────────────────────────────────────────────
  function renderList() {
    const idx = ranked();
    const list = $('list');
    const parts = [];
    const u = deg();
    for (let r = 0; r < Math.min(listShown, idx.length); r++) {
      const i = idx[r], c = CITIES[i];
      const m = state.m;
      const rain = state.rm === 'days' ? rainyDays(Math.round(c.w[m] / 10)) : `${fmtRain(c.pr[m])} rain`;
      const two = state.two;
      const label = two
        ? `${cityLabel(c)}, ${countryOf(c)}: score for both ${scores[i]} (${nameOf(0)} ${scoresA[i]}, ${nameOf(1)} ${scoresB[i]})`
        : `${cityLabel(c)}, ${countryOf(c)}: score ${scores[i]}`;
      let note = '';
      if (two && Math.abs(scoresA[i] - scoresB[i]) >= 15) note = `<span class="nw-row-note">${esc(moods(both(c, m)))}</span>`;
      parts.push(`<li><button type="button" class="nw-row" data-id="${c.i}" aria-label="${esc(label)}">
        <span class="nw-rank">${r + 1}</span>
        <span class="nw-row-name">${esc(cityLabel(c))}<small>${esc(countryOf(c))}</small></span>
        <span class="nw-row-score">${two ? duo(scoresA[i], scoresB[i]) : ''}<span class="nw-badge b${bins[i]}">${scores[i]}</span></span>
        <span class="nw-row-meta"><span>${tShow(c.h[m] / 10)}°/${tShow(c.l[m] / 10)}${u}</span><span>${rain}</span><span>dew ${tShow(c.d[m] / 10)}°</span><span>✈ ${fmtFlight(c.km)}</span></span>
        ${note}
      </button></li>`);
    }
    list.innerHTML = parts.length ? parts.join('') : '<li class="nw-empty-list">No cities match these filters. Try a wider flight time or another region.</li>';
    $('more').hidden = idx.length <= listShown;
    const where = state.reg === '' ? 'worldwide' : `in ${DATA.regions[state.reg]}`;
    const n = idx.length;
    $('list-title').textContent = state.two ? `Best for both of you in ${MONTHS[state.m]}` : `Best matches in ${MONTHS[state.m]}`;
    $('list-sub').textContent = `${n.toLocaleString('en-US')} ${n === 1 ? 'city' : 'cities'} ${where}${state.fl ? `, under ${state.fl} h flight from ${homeName()}` : ` · flight times from ${homeName()}`}`;
  }

  // ── city detail ───────────────────────────────────────
  let detailFrom = null, tableOpen = false;

  function selectCity(id, opts = {}) {
    state.city = id;
    const c = BY_ID.get(id);
    if (opts.from) detailFrom = opts.from.dataset.id;
    $('list-view').hidden = true;
    $('detail').hidden = false;
    update();
    if (opts.zoom) zoomToCity(c);
    if (opts.focus) $('detail').focus({ preventScroll: true });
    const top = $('side').getBoundingClientRect().top;
    const navH = document.querySelector('.top')?.offsetHeight || 76;
    if ((opts.scroll || oneColumn.matches) && (top < navH || top > innerHeight * 0.6)) {
      $('side').scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function closeDetail() {
    state.city = null;
    $('detail').hidden = true;
    $('list-view').hidden = false;
    update();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const back = (detailFrom && $('list').querySelector(`[data-id="${detailFrom}"]`)) || $('list').querySelector('.nw-row');
      if (back) back.focus({ preventScroll: true });
    }));
    detailFrom = null;
  }

  function renderDetail() {
    const el = $('detail');
    if (state.city === null) { el.hidden = true; $('list-view').hidden = false; return; }
    const c = BY_ID.get(state.city);
    el.hidden = false; $('list-view').hidden = true;
    const m = state.m;
    const bm = bestMonths(c);
    const r = both(c, m);
    const s = r.s, parts = r.A.parts;
    const b = binOf(s);
    const u = deg();
    const two = state.two;
    const you = two ? 'both of you' : 'you';
    let best = bm.good.length
      ? `Best months for ${you}: <b>${monthRanges(bm.good)}</b>`
      : `No month reaches ${GOOD} for ${you}. Closest: <b>${MONTHS[bm.top]}</b> (${bm.s[bm.top]}).`;
    if (two) {
      const t = both(c, bm.top);
      if (bm.good.length > 1) best += `<br>Best single month for both: <b>${MONTHS[bm.top]}</b> ${duo(t.A.s, t.B.s)}`;
      else if (bm.good.length === 1) best = `Best month for both of you: <b>${MONTHS[bm.top]}</b> ${duo(t.A.s, t.B.s)}`;
      else best += ` ${duo(t.A.s, t.B.s)}`;
    }
    const whyHtml = two
      ? [r.A, r.B].map((x, i) => `<b>${esc(nameOf(i))} ${x.s}:</b> ${esc(whyText(x.parts).replace('your settings', `${nameOf(i)}'s settings`))}`).join('<br>') +
        `<br><b>Together ${s}</b>: ${esc(moods(r))}.`
      : `<b>Score ${s}:</b> ${esc(whyText(parts))}`;
    const srcName = { wmo: 'WMO 1991–2020 normals', noaa: 'NOAA U.S. 1991–2020 normals', climat: 'DWD CLIMAT reports averaged over 1991–2020', meteostat: 'Meteostat 1991–2020 normals', gsod: 'NOAA daily summaries 2011–2020' }[c.src] || c.src;
    const sun = c.s ? c.s[m] / [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m] : null;
    const stats = [
      ['High', `${tShow(c.h[m] / 10)}${u}`, 'average daily high'],
      ['Low', `${tShow(c.l[m] / 10)}${u}`, 'average night low'],
      ['Rainy days', `${(c.w[m] / 10).toFixed(c.w[m] < 100 ? 1 : 0)}`, 'with 1 mm or more'],
      ['Rain', fmtRain(c.pr[m]), 'monthly total'],
      ['Dew point', `${tShow(c.d[m] / 10)}${u}`, dewWord(c.d[m] / 10)],
      ['Daylight', fmtHours(c.day[m]), 'sunrise to sunset'],
    ];
    if (sun !== null) stats.push(['Sunshine', `${sun.toFixed(1)} h`, 'bright sun a day']);
    stats.push(['Flight', fmtFlight(c.km), `${fmtKm(c.km)} from home`]);

    el.innerHTML = `
      <button type="button" class="nw-back" id="back"><span aria-hidden="true">←</span> All matches</button>
      <div class="nw-d-head">
        <div>
          <h2 id="d-name">${esc(c.n)}</h2>
        </div>
        <span class="nw-badge b${b}" title="${BIN_NAMES[b]} in ${MONTHS[m]}" aria-label="Score ${s} in ${MONTHS[m]}">${s}</span>
      </div>
      <p class="nw-d-where">${esc([c.a, countryOf(c)].filter(Boolean).join(', '))} · ${esc(DATA.regions[c.r])}</p>
      <p class="nw-d-best">${best}</p>
      <p class="nw-d-sec">${two ? 'Score for both, by month' : 'Score by month'} <span>tap a month</span></p>
      <div class="nw-strip" role="group" aria-label="${two ? 'Score for both travelers by month' : 'Score by month'}">
        ${bm.s.map((v, i) => {
          const t = two ? both(c, i) : null;
          const lab = two ? `${MONTHS[i]}: ${v} for both (${nameOf(0)} ${t.A.s}, ${nameOf(1)} ${t.B.s})` : `${MONTHS[i]}: score ${v}`;
          return `<button type="button" class="b${binOf(v)}" data-m="${i}" aria-pressed="${i === m}" aria-label="${esc(lab)}"${two ? ` title="${esc(lab)}"` : ''}><span>${MON[i][0]}</span><b>${v}</b></button>`;
        }).join('')}
      </div>
      <p class="nw-d-sec">Temperature <span>${two ? `${u} · both ranges` : `${u}, high and low`}</span></p>
      <div class="nw-chart" id="chart-t"></div>
      <p class="nw-d-sec">${state.rm === 'days' ? 'Rainy days' : 'Rain'} <span>${state.rm === 'days' ? 'days with 1 mm or more' : (state.u === 'f' ? 'inches a month' : 'mm a month')}</span></p>
      <div class="nw-chart" id="chart-r"></div>
      <p class="nw-d-sec">${MONTHS[m]} <button type="button" id="tbl-btn" aria-expanded="${tableOpen}">${tableOpen ? 'Hide table' : 'All months as a table'}</button></p>
      <div id="tbl" class="nw-tbl" role="region" tabindex="0" aria-label="All months for ${esc(c.n)}, as a table. Scrolls sideways if it is wider than the panel." ${tableOpen ? '' : 'hidden'}></div>
      <dl class="nw-stats">${stats.map(([k, v, sub]) => `<div class="nw-stat"><dt>${k}</dt><dd>${v}<small>${esc(sub)}</small></dd></div>`).join('')}</dl>
      <p class="nw-why">${whyHtml}</p>
      <div class="nw-d-actions">
        <button type="button" class="btn" id="set-home">${state.home === c.i ? 'This is your home' : 'Set as home'}</button>
        <button type="button" class="btn" id="zoom-city">Show on map</button>
      </div>
      <p class="nw-d-foot">Station: ${esc(c.st)} (${c.sk < 1 ? 'in the city' : `${fmtKm(c.sk)} away`}). Source: ${esc(srcName)}${c.ds && c.ds !== c.src ? `; dew point from ${esc({ gsod: 'NOAA daily summaries 2011–2020', wmo: 'WMO normals', climat: 'CLIMAT reports', 'wmo-neighbour': 'a nearby WMO station' }[c.ds] || c.ds)}` : ''}${c.rs ? `; rain from ${esc(c.rs.replace(/\(([\d.]+) km\)/, (x, k) => `(${fmtKm(+k)} away)`))}` : ''}${c.ws && c.ws !== c.src ? `; rainy days from ${esc({ gsod: 'NOAA daily summaries 2011–2020', wmo: 'WMO normals', climat: 'CLIMAT reports', 'climat-neighbour': 'a nearby station’s CLIMAT reports', 'meteostat-daily': 'Meteostat daily data', 'wmo-neighbour': 'a nearby WMO station' }[c.ws] || c.ws)}` : ''}.</p>`;

    $('back').addEventListener('click', closeDetail);
    el.querySelector('.nw-strip').addEventListener('click', e => { const bt = e.target.closest('button[data-m]'); if (bt) { stopPlay(); setMonth(+bt.dataset.m); el.querySelector(`.nw-strip [data-m="${state.m}"]`)?.focus(); } });
    $('set-home').addEventListener('click', () => setHome(c.i));
    $('zoom-city').addEventListener('click', () => zoomToCity(c));
    $('tbl-btn').addEventListener('click', () => { tableOpen = !tableOpen; renderDetail(); $('tbl-btn').focus(); });
    if (tableOpen) renderTable(c, bm.s);
    drawTempChart(c, bm.s);
    drawRainChart(c, bm.s);
  }

  function renderTable(c, s) {
    const u = deg();
    const two = state.two;
    const rows = MONTHS.map((name, m) => {
      const t = two ? both(c, m) : null;
      return `<tr class="${m === state.m ? 'is-sel' : ''}"><td>${MON[m]}</td>${two ? `<td>${t.A.s}</td><td>${t.B.s}</td>` : ''}<td><b>${s[m]}</b></td><td>${tShow(c.h[m] / 10)}</td><td>${tShow(c.l[m] / 10)}</td><td>${(c.w[m] / 10).toFixed(1)}</td><td>${fmtRain(c.pr[m]).replace(/ (mm|in)$/, '')}</td><td>${tShow(c.d[m] / 10)}</td><td>${c.day[m].toFixed(1)}</td></tr>`;
    }).join('');
    const extra = two ? `<th scope="col">${esc(initial(0))}</th><th scope="col">${esc(initial(1))}</th>` : '';
    $('tbl').innerHTML = `<table class="nw-table"><caption class="nw-sr">Monthly climate for ${esc(c.n)}</caption><thead><tr><th scope="col">Month</th>${extra}<th scope="col">${two ? 'Both' : 'Score'}</th><th scope="col">High ${u}</th><th scope="col">Low</th><th scope="col">Rainy days</th><th scope="col">Rain ${state.u === 'f' ? 'in' : 'mm'}</th><th scope="col">Dew pt</th><th scope="col">Daylight h</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function chartFrame(el, H) {
    const W = Math.max(260, el.clientWidth || 340);
    const M = { l: 38, r: 8, t: 10, b: 24 };
    const svg = d3.select(el).html('').append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('width', W).attr('height', H).attr('aria-hidden', 'true');
    const x = d3.scaleBand().domain(d3.range(12)).range([M.l, W - M.r]).paddingInner(0.18).paddingOuter(0.1);
    return { svg, W, H, M, x };
  }

  function monthWash(f, s) {
    // matching months: a light wash behind the column; the chosen month: a darker one
    const g = f.svg.append('g');
    const step = f.x.step();
    s.forEach((v, m) => {
      if (v >= GOOD) g.append('rect').attr('class', 'range').attr('x', f.x(m) - step * 0.09).attr('width', step).attr('y', f.M.t).attr('height', f.H - f.M.t - f.M.b);
    });
    g.append('rect').attr('class', 'sel-col').attr('x', f.x(state.m) - step * 0.09).attr('width', step).attr('y', f.M.t).attr('height', f.H - f.M.t - f.M.b);
  }

  function monthAxis(f) {
    const g = f.svg.append('g').attr('class', 'axis');
    d3.range(12).forEach(m => g.append('text').attr('x', f.x(m) + f.x.bandwidth() / 2).attr('y', f.H - 6).attr('text-anchor', 'middle').text(MON[m][0]));
  }

  function chartHits(f, c) {
    const step = f.x.step();
    f.svg.append('g').selectAll('rect').data(d3.range(12)).join('rect')
      .attr('class', 'hit').attr('x', m => f.x(m) - step * 0.09).attr('width', step).attr('y', 0).attr('height', f.H)
      .on('click', (ev, m) => { stopPlay(); setMonth(m); })
      .on('pointermove', (ev, m) => showChartTip(c, m, ev.clientX, ev.clientY))
      .on('pointerleave', hideChartTip);
  }

  function showChartTip(c, m, x, y) {
    const tip = $('tip');
    const r = both(c, m);
    const s = r.s;
    tip.innerHTML = `<div class="t-score"><span class="nw-badge b${binOf(s)}">${s}</span><small>${MONTHS[m]}${r.B ? ' for both' : ''}</small></div>
      ${r.B ? `<div class="t-row">${duo(r.A.s, r.B.s)}</div>` : ''}
      <div class="t-row"><span class="key" style="background:var(--nw-temp)"></span> High ${tShow(c.h[m] / 10)}° · low ${tShow(c.l[m] / 10)}°</div>
      <div class="t-row"><span class="key" style="background:var(--nw-rain)"></span> ${(c.w[m] / 10).toFixed(1)} rainy days · ${fmtRain(c.pr[m])}</div>
      <div class="t-row">Dew point ${tShow(c.d[m] / 10)}° · ${fmtHours(c.day[m])} daylight</div>`;
    placeTip(x, y, 'left');
  }
  function hideChartTip() { $('tip').hidden = true; }

  function drawTempChart(c, s) {
    const el = $('chart-t');
    const f = chartFrame(el, 184);
    const hi = c.h.map(v => tShow(v / 10)), lo = c.l.map(v => tShow(v / 10));
    const ranges = (state.two ? state.p : [state.p[0]]).map(q => q.t);
    const rMin = Math.min(...ranges.map(r => r[0])), rMax = Math.max(...ranges.map(r => r[1]));
    const y = d3.scaleLinear().domain([Math.min(d3.min(lo), rMin) - 3, Math.max(d3.max(hi), rMax) + 3]).nice().range([f.H - f.M.b, f.M.t]);
    monthWash(f, s);
    const ticks = y.ticks(4);
    const grid = f.svg.append('g').attr('class', 'grid');
    ticks.forEach(t => grid.append('line').attr('x1', f.M.l).attr('x2', f.W - f.M.r).attr('y1', y(t)).attr('y2', y(t)));
    const ax = f.svg.append('g').attr('class', 'axis');
    ticks.forEach(t => ax.append('text').attr('x', f.M.l - 6).attr('y', y(t) + 5).attr('text-anchor', 'end').text(`${t}°`));
    monthAxis(f);
    const cx = m => f.x(m) + f.x.bandwidth() / 2;
    // comfort range(s): a light band between two dashed reference lines; where two bands overlap
    // the wash doubles, so the overlap reads as "comfortable for both"
    const gap = (ms, v) => Math.min(...ms.flatMap(i => [hi[i], lo[i]].map(a => Math.abs(y(a) - (y(v) - 8)))));
    ranges.forEach(([r0, r1]) => {
      if (state.two) f.svg.append('rect').attr('class', 'comfort').attr('x', f.M.l).attr('width', f.W - f.M.r - f.M.l).attr('y', y(r1)).attr('height', Math.max(0, y(r0) - y(r1)));
      [r0, r1].forEach(v => f.svg.append('line').attr('class', 'ref').attr('x1', f.M.l).attr('x2', f.W - f.M.r).attr('y1', y(v)).attr('y2', y(v)));
    });
    // Range labels: try four spots (left/right, above/below the dashed line) and take the first
    // where the label's whole width is clear of the high and low lines, the other dashed lines,
    // the selected month's labels and the labels already placed. If none is clear, the name goes
    // into the chart heading instead.
    const sm = state.m;
    const smAnchor = sm < 2 ? 'start' : sm > 9 ? 'end' : 'middle';
    const smX = smAnchor === 'start' ? cx(sm) - 6 : smAnchor === 'end' ? cx(sm) + 6 : cx(sm);
    const smW = 66;
    const sx0 = smAnchor === 'start' ? smX : smAnchor === 'end' ? smX - smW : smX - smW / 2;
    const taken = [
      { x0: sx0, x1: sx0 + smW, y0: y(hi[sm]) - 24, y1: y(hi[sm]) - 4 },
      { x0: sx0, x1: sx0 + smW, y0: y(lo[sm]) + 3, y1: y(lo[sm]) + 22 },
      { x0: cx(sm) - 6, x1: cx(sm) + 6, y0: y(hi[sm]) - 6, y1: y(hi[sm]) + 6 },
      { x0: cx(sm) - 6, x1: cx(sm) + 6, y0: y(lo[sm]) - 6, y1: y(lo[sm]) + 6 },
    ];
    const lineY = (arr, x) => { // the line's height at x (straight between month centres)
      const t = (x - cx(0)) / (cx(1) - cx(0));
      const k = Math.max(0, Math.min(10.999, t));
      const a = Math.floor(k), u2 = k - a;
      return y(arr[a] * (1 - u2) + arr[a + 1] * u2);
    };
    const clear = b => {
      for (let x = b.x0; x <= b.x1; x += 3) {
        for (const arr of [hi, lo]) { const yy = lineY(arr, x); if (yy >= b.y0 - 3 && yy <= b.y1 + 3) return false; }
      }
      if (ranges.some(([r0, r1]) => [r0, r1].some(v => y(v) > b.y0 + 1 && y(v) < b.y1 - 1))) return false;
      return !taken.some(o => b.x0 < o.x1 + 3 && b.x1 > o.x0 - 3 && b.y0 < o.y1 + 2 && b.y1 > o.y0 - 2);
    };
    const dropped = [];
    ranges.forEach(([r0, r1], k) => {
      const name = state.two ? `${nameOf(k)} ${r0}–${r1}°` : `your range ${r0}–${r1}°`;
      const w = name.length * 7.4 + 6, yl = y(r1);
      const preferLeft = gap([0, 1, 2, 3], r1) > gap([8, 9, 10, 11], r1);
      const spots = [];
      for (const up of [true, false]) for (const left of [preferLeft, !preferLeft]) {
        const x0 = left ? f.M.l + 2 : f.W - f.M.r - w;
        spots.push({ left, x0, b: { x0, x1: x0 + w, y0: up ? yl - 19 : yl + 3, y1: up ? yl - 2 : yl + 20 }, base: up ? yl - 4 : yl + 17 });
      }
      const spot = spots.find(sp => clear(sp.b));
      if (!spot) { dropped.push(name); return; }
      taken.push(spot.b);
      f.svg.append('text').attr('class', 'ref-l').attr('x', spot.left ? f.M.l + 2 : f.W - f.M.r).attr('y', spot.base).attr('text-anchor', spot.left ? 'start' : 'end').text(name);
    });
    if (dropped.length) {
      const sp = el.previousElementSibling?.querySelector('span');
      if (sp) sp.textContent += ` · dashed: ${dropped.join(', ')}`;
    }
    const area = d3.area().x((d, m) => cx(m)).y0((d, m) => y(lo[m])).y1((d, m) => y(hi[m])).curve(d3.curveMonotoneX);
    f.svg.append('path').attr('class', 'band').attr('d', area(hi));
    const line = arr => d3.line().x((d, m) => cx(m)).y(d => y(d)).curve(d3.curveMonotoneX)(arr);
    f.svg.append('path').attr('class', 'hi').attr('d', line(hi));
    f.svg.append('path').attr('class', 'lo').attr('d', line(lo));
    const m = state.m;
    f.svg.append('circle').attr('class', 'dot-hi').attr('cx', cx(m)).attr('cy', y(hi[m])).attr('r', 4.5);
    f.svg.append('circle').attr('class', 'dot-lo').attr('cx', cx(m)).attr('cy', y(lo[m])).attr('r', 4);
    const anchor = m < 2 ? 'start' : m > 9 ? 'end' : 'middle';
    const ax0 = anchor === 'start' ? cx(m) - 6 : anchor === 'end' ? cx(m) + 6 : cx(m);
    f.svg.append('text').attr('class', 'lbl').attr('x', ax0).attr('y', y(hi[m]) - 9).attr('text-anchor', anchor).text(`high ${hi[m]}°`);
    f.svg.append('text').attr('class', 'lbl muted').attr('x', ax0).attr('y', y(lo[m]) + 17).attr('text-anchor', anchor).text(`low ${lo[m]}°`);
    chartHits(f, c);
  }

  function drawRainChart(c, s) {
    const el = $('chart-r');
    const f = chartFrame(el, 120);
    const days = state.rm === 'days';
    const vals = days ? c.w.map(v => v / 10) : c.pr.map(v => state.u === 'f' ? inch(v) : v);
    const limOf = q => days ? (q.rd >= RD_ANY ? null : q.rd) : (rainAnyAmt(q) ? null : q.ra);
    const people = state.two ? [0, 1] : [0];
    let limits = people.map(i => ({ i, v: limOf(state.p[i]) })).filter(l => l.v !== null);
    if (limits.length === 2 && limits[0].v === limits[1].v) limits = [{ i: -1, v: limits[0].v }];
    const top = Math.max(d3.max(vals), ...limits.map(l => l.v), 0) * 1.12 || 1;
    const y = d3.scaleLinear().domain([0, top]).nice(3).range([f.H - f.M.b, f.M.t + 4]);
    monthWash(f, s);
    const ticks = y.ticks(3);
    const grid = f.svg.append('g').attr('class', 'grid');
    ticks.forEach(t => grid.append('line').attr('x1', f.M.l).attr('x2', f.W - f.M.r).attr('y1', y(t)).attr('y2', y(t)));
    const ax = f.svg.append('g').attr('class', 'axis');
    ticks.forEach(t => ax.append('text').attr('x', f.M.l - 6).attr('y', y(t) + 5).attr('text-anchor', 'end').text(t));
    monthAxis(f);
    const bw = Math.min(24, f.x.bandwidth() * 0.78);
    const r = 4;
    const barPath = (x0, y0, w, h) => {
      if (h <= 0.5) return '';
      const rr = Math.min(r, h, w / 2);
      return `M${x0},${y0 + h}V${y0 + rr}Q${x0},${y0} ${x0 + rr},${y0}H${x0 + w - rr}Q${x0 + w},${y0} ${x0 + w},${y0 + rr}V${y0 + h}Z`;
    };
    vals.forEach((v, m) => {
      const x0 = f.x(m) + (f.x.bandwidth() - bw) / 2;
      const y0 = y(v), h = y(0) - y0;
      f.svg.append('path').attr('class', 'bar').attr('d', barPath(x0, y0, bw, h));
    });
    f.svg.append('line').attr('class', 'base').attr('x1', f.M.l).attr('x2', f.W - f.M.r).attr('y1', y(0)).attr('y2', y(0));
    limits.forEach((l, k) => {
      f.svg.append('line').attr('class', 'ref').attr('x1', f.M.l).attr('x2', f.W - f.M.r).attr('y1', y(l.v)).attr('y2', y(l.v));
      let refLeft = Math.max(vals[0], vals[1], vals[2], vals[3]) < Math.max(vals[8], vals[9], vals[10], vals[11]);
      if (k === 1) refLeft = !refLeft;
      const who = l.i < 0 ? 'max for both' : state.two ? `${nameOf(l.i)} max` : 'your max';
      f.svg.append('text').attr('class', 'ref-l').attr('x', refLeft ? f.M.l + 2 : f.W - f.M.r).attr('y', y(l.v) - 4).attr('text-anchor', refLeft ? 'start' : 'end').text(`${who} ${l.v}${days ? '' : state.u === 'f' ? ' in' : ' mm'}`);
    });
    const m = state.m;
    const v = vals[m];
    const label = days ? v.toFixed(v < 10 ? 1 : 0) : (state.u === 'f' ? v.toFixed(1) : Math.round(v));
    f.svg.append('text').attr('class', 'lbl').attr('x', f.x(m) + f.x.bandwidth() / 2).attr('y', y(v) - 5).attr('text-anchor', 'middle').text(label);
    chartHits(f, c);
  }

  // ── update loop ───────────────────────────────────────
  let raf = 0, liveTimer = 0;
  function update() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      syncControls();
      computeScores();
      renderDots();
      placeMarks();
      placeLabels();
      const { good, n } = renderLegend();
      if ($('detail').hidden === false || state.city !== null) renderDetail();
      renderList();
      writeHash();
      clearTimeout(liveTimer);
      liveTimer = setTimeout(() => {
        $('live').textContent = state.city !== null
          ? `${BY_ID.get(state.city).n}, ${MONTHS[state.m]}: score ${score(BY_ID.get(state.city), state.m)}.`
          : `${MONTHS[state.m]}: ${good} of ${n} cities score 75 or more${state.two ? ' for both of you' : ''}.`;
      }, 700);
    });
  }

  // ── boot ──────────────────────────────────────────────
  async function boot() {
    try {
      const [d, w] = await Promise.all([
        fetch(`data/cities.json${vq}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
        fetch(`data/world.json${vq}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      ]);
      DATA = d; WORLD = w;
    } catch (e) {
      $('map-title').textContent = 'The climate data did not load. Please reload the page.';
      return;
    }
    CITIES = DATA.cities;
    CITIES.forEach((c, i) => { c._idx = i; c.day = daylight(c.lat); BY_ID.set(c.i, c); });
    $('region').insertAdjacentHTML('beforeend', DATA.regions.map((r, i) => `<option value="${i}">${esc(r)}</option>`).join(''));
    const count = CITIES.length.toLocaleString('en-US');
    $('method-count').textContent = `The map has ${count} cities from GeoNames: hand-picked travel destinations, capitals, then the largest cities in each country, spaced out so that no part of the map crowds out the rest.`;

    Object.assign(state, readHash());
    bInit = state.two || /(^|&)(t2|nb)=/.test(location.hash.slice(1));
    $('prefs').open = state.two; // collapsed at first: the summary line shows the settings, and the map starts higher
    computeDistances();
    buildMonths();
    bindControls();
    bindSearch();
    initMap();
    update();
    // open the city panel from a shared link
    if (state.city !== null) { $('list-view').hidden = true; $('detail').hidden = false; }
  }

  boot();
})();
