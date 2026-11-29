// Run the NYC map's physics and computer player in Node, with no browser and no screen.
// For when no browser tab is available: headless Chrome is banned on this Mac (L-269).
//   PATH=/usr/local/bin:$PATH node nyc/tools/node_sim.mjs [path to three.module.js] [--secs 40] [--race-secs 600]
// The page's script runs against stand-ins for the DOM, the canvas and the renderer, with the city's
// chunks (data/nyc.json, data/c/*) read from disk; then the tests below drive window.__game:
// geometry around Times Square and in each of the other four boroughs, the computer player roaming
// from each, a bridge deck, a gable roof, a splash, the start map and every race. Exits 1 on any error.
// Not part of the deployed game.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const SECS = +arg('secs', 40), RACE_SECS = +arg('race-secs', 600);
const threePath = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(root, '../node_modules/three/build/three.module.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
let src = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
src = src.replace("import * as THREE from 'three';", `import * as THREE from ${JSON.stringify(pathToFileURL(threePath).href)};`);
src = src.replace(/new THREE\.WebGLRenderer\([^)]*\)/, 'globalThis.__fakeRenderer');

// a stand-in that accepts anything: every property is another stand-in, and calling one returns one
const any = () => {
  const f = function () { return any(); };
  return new Proxy(f, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return undefined;
      if (k in t) return t[k];
      t[k] = any(); return t[k];
    },
    set(t, k, v) { t[k] = v; return true; },
  });
};
const el = () => {
  const e = any(); e.hidden = false; e.style = {}; e.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  e.textContent = ''; e.innerHTML = ''; e.value = ''; e.addEventListener = () => {};
  e.getContext = () => any(); e.width = 64; e.height = 64; e.getBoundingClientRect = () => ({ left: 0, top: 0, width: 390, height: 700 }); return e;
};
const els = {};
globalThis.document = {
  getElementById: id => (els[id] ||= el()), createElement: () => el(), createElementNS: () => el(), addEventListener: () => {},
  querySelector: () => el(), querySelectorAll: () => [], documentElement: el(), fullscreenElement: null, hidden: false,
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false });
globalThis.innerWidth = 390; globalThis.innerHeight = 780; globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = () => 0;
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.location = { hostname: 'localhost', protocol: 'http:', pathname: '/', hash: '', search: '' };
const fetched = { n: 0, bytes: 0, missing: 0 };
globalThis.fetch = async (url) => {   // the game's own data comes from disk; everything else is offline
  const rel = String(url).split('?')[0], f = path.join(root, rel);
  if (!rel.startsWith('data/') || !fs.existsSync(f)) { fetched.missing++; return { ok: false, status: 404, json: async () => null, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) }; }
  const b = fs.readFileSync(f); fetched.n++; fetched.bytes += b.length;
  return { ok: true, status: 200, json: async () => JSON.parse(b.toString('utf8')), text: async () => b.toString('utf8'), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};
globalThis.screen = { orientation: { angle: 0 } };
globalThis.__fakeRenderer = { setPixelRatio() {}, setSize() {}, render() {}, domElement: el() };
globalThis.Image = class { set src(v) {} };
const problems = [];
const origErr = console.error, origWarn = console.warn;
console.error = (...a) => { problems.push('error: ' + a.map(String).join(' ')); origErr(...a); };
console.warn = (...a) => { if (!/Leaderboard/.test(a[0])) problems.push('warn: ' + a.map(String).join(' ')); origWarn(...a); };
process.on('unhandledRejection', e => { problems.push('unhandled: ' + (e?.stack || e)); origErr('UNHANDLED', e); });

const tmp = path.join(os.tmpdir(), 'city-swinger-nyc-node-sim.mjs');
fs.writeFileSync(tmp, src);
const T0 = Date.now();
await import(pathToFileURL(tmp).href);
const g = globalThis.__game;
for (let k = 0; k < 1500 && !g.S.menuReady && !g.CITY.err; k++) await new Promise(r => setTimeout(r, 20));
if (!g.S.menuReady) { console.log('the menu never came up', g.CITY.err); process.exit(1); }
const M = g.CITY.meta, LM = M.landmarks;
console.log(`version ${g.VERSION} · ${M.chunks.length} chunks in the index, ${Object.keys(LM).length} landmarks, ${g.RACES.length} races · menu up in ${Date.now() - T0} ms`);
const tick = async n => { for (let i = 0; i < n; i++) { g.tick(1 / 60); if (i % 10 === 0) await new Promise(r => setTimeout(r, 0)); } };
const ready = () => [...g.CITY.chunks.values()].filter(c => c.state === 'ready');

// the races must stay the eight Manhattan Swinger boards, in their order, on landmarks that exist
const OLD = [['empire', 'chrysler'], ['times', 'bethesda'], ['wtc', 'washsq'], ['flatiron', 'empire'], ['battery', 'wtc'],
  ['washsq', 'unionsq', 'flatiron'], ['hudsonyards', 'times', 'rockefeller', 'grandcentral'], ['brooklynbridge', 'wtc', 'empire']];
const same = JSON.stringify(g.RACES) === JSON.stringify(OLD);
if (!same) problems.push('error: the races are not the eight old boards in order');
for (const r of g.RACES) for (const k of r) if (!LM[k]) problems.push('error: race landmark missing: ' + k);
console.log(`races: ${g.RACES.length}, same order as the boards manhattan-swinger-r0..r${g.RACES.length - 1}: ${same ? 'yes' : 'NO'}`);

const emp = LM.empire, eb = g.near(emp.x, emp.z, 30).sort((a, b) => b.top - a.top)[0];
console.log(`Empire State Building found: ${eb ? `${eb.top.toFixed(0)} m to the roof (real: 381 m)` : 'no'} · ground at Times Square ${g.groundAt(0, 0).toFixed(1)} m`);
if (!eb || eb.top < 300) problems.push('error: no Empire State Building');

// geometry: the tiles around a point, built the way the phone would; every triangle wound to face its
// normal, and the walls facing out of their buildings
function geometry(label, x, z) {
  const meshes = [];
  for (const c of g.CITY.chunks.values()) if (c.state === 'ready') c.tileMesh.forEach((m, t) => { if (m && Math.hypot(c.ox + (t % 4 + .5) * 250 - x, c.oz + ((t / 4 | 0) + .5) * 250 - z) < 700) meshes.push(m); });
  let tris = 0, walls = 0, wound = 0, out = 0, behind = 0;
  for (const m of meshes) {
    const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, I = m.geometry.index.array;
    for (let t = 0; t < I.length; t += 3) {
      tris++;
      const a = I[t], b = I[t + 1], c = I[t + 2], nx = N.getX(a), ny = N.getY(a), nz = N.getZ(a);
      const ux = P.getX(b) - P.getX(a), uy = P.getY(b) - P.getY(a), uz = P.getZ(b) - P.getZ(a), vx = P.getX(c) - P.getX(a), vy = P.getY(c) - P.getY(a), vz = P.getZ(c) - P.getZ(a);
      if ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz > 0) wound++;
      if (Math.abs(ny) > .1 || walls > 30000) continue;
      walls++;
      const mx = (P.getX(a) + P.getX(b) + P.getX(c)) / 3, my = (P.getY(a) + P.getY(b) + P.getY(c)) / 3, mz = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3;
      const bs = g.near(mx, mz, 1), solid = (px, pz) => bs.some(bb => my >= bb.base && my <= bb.top && g.inside(bb, px, pz));
      if (solid(mx - nx * .4, mz - nz * .4)) { behind++; if (!solid(mx + nx * .4, mz + nz * .4)) out++; }
    }
  }
  const nb = g.near(x, z, 300).length, tall = g.tallestNear(x, z, 300);
  console.log(`  geometry: ${meshes.length} tiles within 700 m, ${Math.round(tris / 1000)}k triangles, ${(100 * wound / Math.max(1, tris)).toFixed(1)}% wound to face their normal; ` +
    `${(100 * out / Math.max(1, behind)).toFixed(1)}% of ${behind} walls with their building behind them face open air; ${nb} buildings within 300 m, the tallest ${tall ? (tall.top - tall.base).toFixed(0) + ' m' : 'none'}; ground ${g.groundAt(x, z).toFixed(1)} m`);
  if (!meshes.length || !tris) problems.push(`error: no geometry around ${label}`);
  if (tris && wound / tris < .97) problems.push(`error: triangles wound the wrong way around ${label}`);
}

// the start spots: Times Square, then one among taller buildings in each of the other four boroughs
const STARTS = [
  ['Times Square (Manhattan)', LM.times],
  ['Downtown Brooklyn (Borough Hall)', LM.borohall],
  ['Long Island City (Queensboro Plaza)', LM.queensboro],
  ['the Grand Concourse (Bronx County Courthouse)', LM.courthouse],
  ['St. George (Staten Island Borough Hall)', LM.sibhall],
];
console.log(`free roam, ${SECS} s each, the computer player:`);
for (const [label, l] of STARTS) {
  const t0 = Date.now();
  await g.startRun('roam', { x: l.x, z: l.z, bot: true });
  const spot = g.tallSpot(l.x, l.z);
  console.log(`${label}: started at ${Math.round(g.H.p.x)}, ${Math.round(g.H.p.z)} (${Math.round(Math.hypot(g.H.p.x - l.x, g.H.p.z - l.z))} m from the landmark, among buildings of ${spot.bar} m or more), ${Math.round(g.H.p.y - g.groundAt(g.H.p.x, g.H.p.z))} m up; ${ready().length} chunks ready (${Date.now() - t0} ms)`);
  geometry(label, l.x, l.z);
  g.toMenu();
  const [r] = await g.sim(SECS, [[l.x, l.z]]);
  console.log(`  roam: travelled ${r.travelled} m (${r.straight} m from the start), on rope ${r.onRope}, ${r.street} s on the street, ${r.splashes} splashes, ${r.ropes} ropes, ${r.chunks} chunks loaded (${Date.now() - t0} ms)`);
  if (r.travelled < 150) problems.push(`error: roam from ${label} only travelled ${r.travelled} m`);
}
{ // a few more of the old Manhattan starts
  const t0 = Date.now();
  for (const r of await g.sim(SECS, ['empire', 'wtc', 'washsq', 'columbus', 'cathedral'].map(k => [LM[k].x, LM[k].z])))
    console.log(`  roam from ${r.start}: travelled ${r.travelled} m (${r.straight} m from the start), on rope ${r.onRope}, ${r.street} s on the street, ${r.splashes} splashes, ${r.ropes} ropes`);
  console.log(`  (${Date.now() - t0} ms)`);
}
{ // a bridge deck you can run on, and a gable roof you can stand on
  await g.startRun('roam', { x: LM.brooklynbridge.x, z: LM.brooklynbridge.z, bot: true }); await tick(60);
  const d = g.deckTest(); console.log(`bridge deck near the Brooklyn Bridge: ${d.pass ? 'PASS' : 'FAIL'} · ${JSON.stringify(d)}`); if (!d.pass) problems.push('error: bridge deck test failed');
  g.toMenu();
  await g.startRun('roam', { x: LM.todthill.x, z: LM.todthill.z, bot: true });
  const r = g.gableTest(); console.log(`gable roof on Staten Island: ${r.pass ? 'PASS' : 'FAIL'} · ${JSON.stringify(r)}`); if (!r.pass) problems.push('error: gable roof test failed');
  g.toMenu();
}
{ // the start map of the five boroughs, and the race list
  g.drawMap(); g.fillRaces(); console.log('start map and race list drawn');
}
{ // a splash: into the East River, and back on the last safe spot
  await g.startRun('roam', { x: LM.times.x, z: LM.times.z });
  await g.loadAround(2300, 900, 300);   // the East River off Midtown: find water there
  let wx = null; for (let x = 1500; x < 3500 && wx == null; x += 20) if (g.kindAt(x, 900) === 0) wx = x + 40;
  const safe = g.S.lastSafe.clone(), wet = wx != null && g.kindAt(wx, 900) === 0;
  g.H.p.set(wx ?? 2300, 3, 900); g.H.v.set(0, -5, 0); g.H.state = 'air'; for (const h of g.hooks) h.state = 'off';
  await tick(150);
  console.log(`splash into the East River at x ${wx} (water there: ${wet}): ${g.S.splashes} splash, back at ${Math.round(g.H.p.x)}, ${Math.round(g.H.p.z)} (${Math.round(Math.hypot(g.H.p.x - safe.x, g.H.p.z - safe.z))} m from the last safe spot), phase ${g.S.phase}`);
  if (!wet || g.S.splashes < 1 || g.S.phase !== 'play') problems.push('error: splash test failed');
  g.toMenu();
}
console.log('races, the computer player:');
for (let i = 0; i < g.RACES.length; i++) {
  const t0 = Date.now(), r = await g.raceSim(i, RACE_SECS);
  console.log(`  race ${i}: ${r.race}: ${r.finished ? 'finished in ' + r.time + ' s' : `did not finish, reached checkpoint ${r.checkpoint} of ${r.of} in ${r.time} s`}, ${r.splashes} splashes (${Date.now() - t0} ms)`);
}
console.log(`files read: ${fetched.n} (${(fetched.bytes / 1e6).toFixed(1)} MB), missing: ${fetched.missing}`);
console.log(problems.length ? `PROBLEMS (${problems.length}):\n  ` + [...new Set(problems)].slice(0, 20).join('\n  ') : 'no exceptions, no warnings');
process.exit(problems.some(p => !p.startsWith('warn')) ? 1 : 0);
