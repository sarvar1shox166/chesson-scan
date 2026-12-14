// chess.on avto-ban skaneri: yangi reytingli partiyalarni Stockfish bilan tahlil qilib, aniqlikni botga yuboradi.
// Tahlil kodi va dvigatel saytning o'zidan olinadi (analiz.js + Stockfish 17.1 lite) — aniqlik o'yin sahifasidagi bilan bir xil.
//   GitHub Actions: .github/workflows/scan.yml (jadval + bot uyg'otadi; navbat tugamasa o'zini qayta ishga tushiradi), sirlar SCAN_URL va SCAN_KEY
//   Lokal:  SCAN_URL=http://127.0.0.1:8787 SCAN_KEY=... node tools/scan/scan.mjs
import { writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';

const BASE = String(process.env.SCAN_URL || '').replace(/\/$/, '');
const KEY = process.env.SCAN_KEY || '';
const DEPTH = Number(process.env.SCAN_DEPTH || 14);
const MOVETIME = Number(process.env.SCAN_MOVETIME || 400);
// chess.on turnirlari va shikoyat qilingan partiyalar (navbatda deep=1) — chuqurroq: aniqlik bahosi ishonchliroq
const DEEP = Number(process.env.SCAN_DEEP_DEPTH || 18);
const DEEP_MOVETIME = Number(process.env.SCAN_DEEP_MOVETIME || 1000);
const BUDGET = Number(process.env.SCAN_MINUTES || 10) * 60e3; // bitta ishga tushish chegarasi (GitHub'da 45)
const CONC = Number(process.env.SCAN_CONC || 4);               // parallel dvigatellar (GitHub runner — 4 yadro)
const BATCH = 2 * CONC;
const ENGINE = 'stockfish-17.1-lite-single-03e3232';
if (!BASE || !KEY) { console.error('SCAN_URL va SCAN_KEY kerak'); process.exit(1); }
const t0 = Date.now();

async function get(path, bin) {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return bin ? Buffer.from(await r.arrayBuffer()) : r.text();
}
async function api(path, body) {
  const r = await fetch(`${BASE}/api/scan/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Scan-Key': KEY, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

globalThis.window = globalThis;
vm.runInThisContext(await get('/common/lib/chess.js'));
vm.runInThisContext(await get('/play/analiz.js'));
const Chess = vm.runInThisContext('Chess');
const { Analiz } = globalThis;
const dir = join(tmpdir(), 'chesson_scan');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'sf.cjs'), await get(`/engine/${ENGINE}.js`, true));
writeFileSync(join(dir, 'sf.wasm'), await get(`/engine/${ENGINE}.wasm`, true));

function engine() {
  const p = spawn(process.execPath, [join(dir, 'sf.cjs')], { stdio: ['pipe', 'pipe', 'inherit'] });
  let cb = null, buf = '';
  p.stdout.on('data', (d) => {
    buf += d.toString();
    const parts = buf.split('\n');
    buf = parts.pop();
    for (const l of parts) if (cb) cb(l);
  });
  return new Analiz.Engine({ send: (c) => p.stdin.write(c + '\n'), onLine: (f) => { cb = f; }, terminate: () => p.kill() });
}

const num = (x) => typeof x === 'number' && Number.isFinite(x);
async function one(g) {
  const c = new Chess();
  const uci = c.load_pgn(g.pgn || '') ? c.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || '')) : [];
  if (uci.length < 2) return null;
  const eng = engine();
  try {
    const res = await Analiz.analyzeGame(eng, uci, g.deep ? { depth: DEEP, movetime: DEEP_MOVETIME } : { depth: DEPTH, movetime: MOVETIME });
    return num(res.accuracy.w) && num(res.accuracy.b) ? { id: g.id, acc_w: res.accuracy.w, acc_b: res.accuracy.b, ply: uci.length } : null;
  } catch (e) {
    console.error(g.id, e);
    return null;
  } finally {
    eng.quit();
  }
}

const seen = new Set();
let total = 0, more = false;
for (;;) {
  if (Date.now() - t0 >= BUDGET) { more = true; break; }
  const { games } = await api(`queue?n=${BATCH}`);
  const todo = games.filter((g) => !seen.has(g.id));
  if (!todo.length) break;
  const results = [], skip = [];
  for (let i = 0; i < todo.length; i += CONC) {
    const part = todo.slice(i, i + CONC);
    part.forEach((g) => seen.add(g.id));
    (await Promise.all(part.map(one))).forEach((r, k) => (r ? results.push(r) : skip.push(part[k].id)));
  }
  const r = await api('result', { results, skip });
  total += results.length;
  console.log(`${new Date().toISOString()} tahlil: ${results.length}, o'tkazildi: ${skip.length}, ban: ${r.flagged}, sariq: ${r.yellow}, shikoyat yopildi: ${r.closed}`);
}
// navbat tugamadi — workflow o'zini qayta ishga tushiradi (scan.yml «more»)
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `more=${more ? 1 : 0}\n`);
console.log(`tugadi: ${total} partiya, ${((Date.now() - t0) / 1000).toFixed(0)} s${more ? ', navbat hali bor' : ''}`);
