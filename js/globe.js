/* The glass globe: land as dots (Natural Earth through world-atlas, vendored in viz/nice-weather/data)
   and an arc from home (Virginia) to each place the owner has travelled to. Needs three.js r128 and topojson-client.
   The canvas (#gl) is fixed behind the page and fades out before the element marked [data-globe-end]. */
(() => {
  const canvas = document.getElementById('gl');
  if (!canvas || !window.THREE) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { canvas.remove(); return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, .1, 100); camera.position.set(0, 0, 6);
  const T = { value: 0 };

  const VS = `
    varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = mv.xyz; gl_Position = projectionMatrix * mv; }`;
  const FS = `
    uniform float t; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    vec3 hsv(float h,float s,float v){vec3 k=clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);return v*mix(vec3(1.),k,s);}
    void main(){ vec3 n = normalize(vN); float fr = pow(1. - max(dot(n, vV), 0.), 2.2);
      float hue = fract(.62 + dot(n, vec3(.35, .55, .2)) * .5 + t * .03 + (vP.x + vP.y) * .04);
      vec3 iri = hsv(hue, .55, 1.);
      vec3 base = mix(vec3(.04, .04, .07), iri * .9, .25 + fr * .95);
      float spec = pow(max(dot(reflect(-vV, n), normalize(vec3(.4, .8, .6))), 0.), 40.);
      gl_FragColor = vec4(base + spec * .9 + fr * iri * .35, 1.); }`;

  const ll = (lat, lon, r) => { const ph = (90 - lat) * Math.PI / 180, th = (lon + 180) * Math.PI / 180; return new THREE.Vector3(-r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)); };

  const globe = new THREE.Group();
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(1.2, 96, 64), new THREE.ShaderMaterial({ uniforms: { t: T }, vertexShader: VS, fragmentShader: FS })));
  // Home (Virginia), then every place the owner has travelled to (list from the owner, 2026-12-20).
  // Each arc is coloured by its direction from home, so neighbouring arcs differ.
  const home = ll(38.96, -77.34, 1).normalize();
  const places = [
    ['California', 36.78, -119.42], ['Arizona', 36.86, -111.37], ['Banff', 51.18, -115.57], ['Toronto', 43.65, -79.38], ['New York', 40.71, -74.0],
    ['Ohio', 39.96, -82.99], ['Michigan', 42.73, -84.55], ['Indiana', 39.77, -86.16], ['Chicago', 41.88, -87.63], ['Florida', 28.54, -81.38],
    ['Mexico', 20.68, -88.57], ['Ecuador', -0.18, -78.47], ['Galápagos', -0.75, -90.3],
    ['Spain', 40.42, -3.7], ['France', 48.86, 2.35], ['Germany', 50.11, 8.68], ['Croatia', 42.96, 17.13],
    ['Beijing', 39.9, 116.41], ['Jinan', 36.65, 117.12], ['Shanghai', 31.23, 121.47], ['Chongqing', 29.56, 106.55],
    ['Taiwan', 23.51, 120.8], ['Japan', 35.36, 138.73], ['Thailand', 13.75, 100.5],
  ];
  const bearing = (la, lo) => { const r = Math.PI / 180, p1 = 38.96 * r, p2 = la * r, dl = (lo + 77.34) * r; return (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / r + 360) % 360; };
  const arcs = places.map(([, la, lo]) => ({ la, lo, to: ll(la, lo, 1).normalize() })).map(p => ({ ...p, th: home.angleTo(p.to) }))
    .sort((a, b) => a.th - b.th).map((p, i) => {
      const { to, th } = p, pts = [], near = th < .2;            // under about 1,270 km: a low, thin arc
      for (let k = 0; k <= 48; k++) {
        const s = k / 48;
        const q = home.clone().multiplyScalar(Math.sin((1 - s) * th) / Math.sin(th)).add(to.clone().multiplyScalar(Math.sin(s * th) / Math.sin(th)));
        pts.push(q.multiplyScalar(1.21 + (near ? .012 + .1 * th : .04 + .2 * th / Math.PI) * Math.sin(Math.PI * s)));
      }
      const color = new THREE.Color().setHSL(bearing(p.la, p.lo) / 360, .85, .66);
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, near ? .006 : .008, 6, false);
      globe.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color })));
      const dot = new THREE.Mesh(new THREE.SphereGeometry(near ? .02 : .026, 12, 8), new THREE.MeshBasicMaterial({ color }));
      dot.position.copy(to.clone().multiplyScalar(1.212)); globe.add(dot);
      return { geo, delay: .4 + i * .12 };
    });
  const hm = new THREE.Mesh(new THREE.SphereGeometry(.04, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  hm.position.copy(home.clone().multiplyScalar(1.214)); globe.add(hm);

  const base = canvas.dataset.base || '';
  if (window.topojson) fetch(`${base}viz/nice-weather/data/world.json`).then(r => r.json()).then(topo => {
    const land = topojson.feature(topo, topo.objects.countries), W = 1024, H = 512;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    c.fillStyle = '#fff';
    land.features.forEach(f => {
      if (!f.geometry) return;
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      c.beginPath();
      polys.forEach(poly => poly.forEach(ring => ring.forEach(([lo, la], k) => { const x = (lo + 180) / 360 * W, y = (90 - la) / 180 * H; k ? c.lineTo(x, y) : c.moveTo(x, y); })));
      c.fill('evenodd');
    });
    const mask = c.getImageData(0, 0, W, H).data, pos = [], N = 16000, ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - 2 * (i + .5) / N, lat = Math.asin(y) * 180 / Math.PI;
      if (lat < -58) continue;
      const lon = ((i * ga) % (2 * Math.PI)) * 180 / Math.PI - 180;
      const px = Math.min(W - 1, Math.floor((lon + 180) / 360 * W)), py = Math.min(H - 1, Math.floor((90 - lat) / 180 * H));
      if (mask[(py * W + px) * 4 + 3] > 100) { const v = ll(lat, lon, 1.205); pos.push(v.x, v.y, v.z); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { px: { value: 2.4 * renderer.getPixelRatio() } },
      vertexShader: `uniform float px; varying float vF; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vF = normalize(normalMatrix * normalize(position)).z; gl_PointSize = px * (.55 + .45 * max(vF, 0.)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vF; void main(){ vec2 d = gl_PointCoord - .5; if (dot(d, d) > .25) discard; gl_FragColor = vec4(vec3(.86, .9, 1.), .2 + .75 * smoothstep(-.1, .5, vF)); }`,
    });
    globe.add(new THREE.Points(geo, mat));
    if (calm) draw();
  }).catch(() => {});

  const holder = new THREE.Group(); holder.add(globe); scene.add(holder);
  globe.scale.setScalar(.9);
  const end = document.querySelector('[data-globe-end]');
  let fit = 1;
  const size = () => {
    const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const wide = w > 760; holder.position.set(wide ? 1.15 : 0, wide ? .15 : .95, 0); fit = wide ? 1 : .5;
    if (calm) draw();
  };
  let mx = 0, my = 0, rx = 0, ry = 0;
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
  const t0 = performance.now();
  let visible = true;
  function draw(now = performance.now()) {
    const t = calm ? 0 : (now - t0) / 1000;
    rx += (my * .9 - rx) * (calm ? 1 : .05); ry += (mx * 1.2 - ry) * (calm ? 1 : .05);
    globe.rotation.set(.32 + rx * .4, ry * .6 + t * .12 - .3, 0);
    const s = Math.max(0, 1 - scrollY / innerHeight);
    const away = end ? Math.max(0, Math.min(1, end.getBoundingClientRect().top / innerHeight)) : 1;
    const op = (.28 + s * .72) * away;
    canvas.style.opacity = op.toFixed(3);
    visible = op > .01;
    holder.scale.setScalar((.75 + s * .35) * fit);
    arcs.forEach(a => { const p = calm ? 1 : Math.max(0, Math.min(1, (t - a.delay) / 1.3)); a.geo.setDrawRange(0, Math.floor(p * 96) * 36); });
    T.value = t;
    if (visible) renderer.render(scene, camera);
  }
  const loop = now => { draw(now); requestAnimationFrame(loop); };
  addEventListener('resize', size); size();
  if (calm) { addEventListener('scroll', () => requestAnimationFrame(() => draw()), { passive: true }); draw(); }
  else requestAnimationFrame(loop);
})();
