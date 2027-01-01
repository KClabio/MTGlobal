// 52 · Two copies of the site, as the live server runs it (docs/LAUNCH.md: `pm2 start server.js -i 2`), on a small
// server: 2 CPU cores for both, 512 MB each (tests/qa/lib/copies.cjs). Load, stress and a spike beside the one-copy
// numbers of 26–28; one copy crashing; a settings save reaching the other copy; logins and the wrong-password limit
// across both copies; and pictures resized by both copies at once from an empty picture cache.
// 53 · 29's long day (30 people for 4 hours) on the same two copies, with each copy's memory every minute.
// QA_FAST=1 shortens every run (used to try the code); real runs use the durations below.
import { existsSync, readFileSync, renameSync, rmSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import path from 'node:path';
import { runUsers, summarize, makeFlows, LOAD_MARK } from '../lib/load.mjs';
import { Client } from '../lib/http.mjs';
import { QA_ACCOUNTS } from '../lib/data.mjs';
import { QA_PASSWORD, ROOT, PROGRESS, QA_DIR } from '../lib/infra.mjs';

const FAST = process.env.QA_FAST === '1';
const sec = (n) => (FAST ? Math.max(5, Math.round(n / 30)) : n);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TWO = { small: true, copies: 2 };
const CACHE = path.join(ROOT, 'cache', 'images');
const CACHE_SAVED = path.join(ROOT, 'cache', 'images-qa52-saved');
const MARK = ' (QA-52)';
const SERVER_LOG = path.join(QA_DIR, 'server.log');

function publicPages() {
  const p = JSON.parse(readFileSync(PROGRESS, 'utf8'));
  const list = p.steps[0] && p.steps[0].results.pages && p.steps[0].results.pages.list;
  if (!list) throw new Error('Run scenario 0 (smoke) first: it finds the pages the visitors use.');
  return list;
}

/** A one-copy result saved by use cases 26–28, for the side-by-side comparison */
function oneCopy(id, key) {
  try { return JSON.parse(readFileSync(PROGRESS, 'utf8')).steps[id].results[key] || null; } catch { return null; }
}
const brief = (s) => s && { p95: s.pageMs.p95, p50: s.pageMs.p50, errors: s.errors, pagesPerSecond: s.pagesPerSecond, memPeakMB: s.server && s.server.memPeakMB };

/** Runs users with a stats sampler; the summary also tells how the work was shared between the copies */
async function measured(ctx, opts) {
  const samples = [];
  const timer = setInterval(async () => { const s = await ctx.infra.stats(); if (s) samples.push(s); }, 5000);
  const first = await ctx.infra.stats();
  const t0 = Date.now();
  const records = await runUsers({ ...opts, shouldStop: ctx.stopRequested });
  clearInterval(timer);
  const last = await ctx.infra.stats();
  const seconds = (Date.now() - t0) / 1000;
  const s = summarize(records, seconds);
  if (first && last) {
    const all = [first, ...samples, last];
    const perCopy = (last.copies || []).map((c) => {
      const start = (first.copies || []).find((x) => x.pid === c.pid);
      return {
        memPeakMB: Math.max(...all.map((x) => ((x.copies || []).find((y) => y.pid === c.pid) || { memMB: 0 }).memMB)),
        memEndMB: c.memMB,
        cpuSec: +(c.cpuSec - (start ? start.cpuSec : 0)).toFixed(1),
      };
    });
    const cpuTotal = perCopy.reduce((a, c) => a + c.cpuSec, 0) || 1;
    s.server = {
      memStartMB: first.memMB, memPeakMB: Math.max(...all.map((x) => x.memMB)), memEndMB: last.memMB,
      cpuPercentOfOneCore: Math.round((100 * (last.cpuSec - first.cpuSec)) / seconds),
      copies: perCopy.map((c) => ({ ...c, workShare: Math.round((100 * c.cpuSec) / cpuTotal) })),
    };
  }
  s.seconds = Math.round(seconds);
  s.complete = !ctx.stopRequested();
  return { summary: s, records };
}

async function removeLoadRequests(ctx) {
  await (await ctx.infra.db()).collection('quoterequests').deleteMany({ message: { $regex: LOAD_MARK.replace(/[[\]]/g, '\\$&') } });
}

/** Server errors logged so far: one row holds one kind of error, so its count is added up (CLAUDE.md, Lessons) */
async function errorTotal(db) {
  const [r] = await db.collection('errorlogs').aggregate([{ $group: { _id: null, n: { $sum: { $ifNull: ['$count', 1] } } } }]).toArray();
  return r ? r.n : 0;
}

/** What the site's log gained since `from` bytes */
function logSince(from) {
  const size = statSync(SERVER_LOG).size;
  if (size <= from) return '';
  const buf = Buffer.alloc(size - from);
  const fd = openSync(SERVER_LOG, 'r');
  try { readSync(fd, buf, 0, buf.length, from); } finally { closeSync(fd); }
  return buf.toString('utf8');
}

/** Puts the picture cache back if a run stopped while it was moved aside */
function restorePictureCache() {
  if (!existsSync(CACHE_SAVED)) return;
  if (existsSync(CACHE)) rmSync(CACHE, { recursive: true, force: true });
  renameSync(CACHE_SAVED, CACHE);
}

const company = (settings, address) => {
  const ci = settings.contactInfo || {};
  return { companyProfile: settings.companyProfile || '', companyProfileEn: settings.companyProfileEn || '', address, phone: ci.phone || '', email: ci.email || '' };
};

/** n home pages at once (several connections, so both copies answer), each as a new visitor */
async function homeAnswers(n) {
  return Promise.all(Array.from({ length: n }, () => new Client().get('/').catch(() => null)));
}

const PARTS = {
  async load(ctx, flows) {
    await ctx.infra.restartServer(TWO);
    ctx.log(`load: 50 people for ${sec(600)} s on two copies…`);
    const { summary } = await measured(ctx, { users: 50, seconds: sec(600), rampSec: sec(30), flows });
    await removeLoadRequests(ctx);
    if (!summary.complete) return null;
    ctx.log(`load: p95 ${summary.pageMs.p95} ms, errors ${summary.errors}, ${summary.pagesPerSecond} pages/s, work ${summary.server && summary.server.copies.map((c) => `${c.workShare}%`).join(' / ')}`);
    if (summary.pageMs.p95 > 1000 || summary.errors) ctx.finding({ severity: 'high', title: '50 people at once is too slow on two copies', detail: `p95 page time ${summary.pageMs.p95} ms, ${summary.errors} errors`, fix: 'Compare with one copy (26) and check the server size.' });
    return { twoCopies: summary, oneCopy: brief(oneCopy(26, 'small-50')) };
  },

  async stress(ctx, flows) {
    await ctx.infra.restartServer(TWO);
    const steps = {};
    for (const users of [50, 100, 200, 400]) {
      ctx.log(`stress: ${users} people, 0.5–1.5 s between pages, ${sec(90)} s…`);
      const { summary } = await measured(ctx, { users, seconds: sec(90), rampSec: sec(15), think: [500, 1500], flows });
      await removeLoadRequests(ctx);
      if (!summary.complete) return null;
      summary.broke = summary.pageMs.p95 > 3000 || summary.errorRate > 2;
      steps[users] = summary;
      ctx.log(`stress-${users}: p95 ${summary.pageMs.p95} ms, errors ${summary.errorRate}%, ${summary.pagesPerSecond} pages/s, mem ${summary.server && summary.server.memPeakMB} MB${summary.broke ? '  ← limit reached' : ''}`);
      if (summary.broke) break;
    }
    await sleep(5000);
    const { summary: recovery } = await measured(ctx, { users: 10, seconds: sec(60), rampSec: 5, flows });
    if (!recovery.complete) return null;
    const one = oneCopy(27, 'small');
    const oneSteps = {};
    if (one && one.steps) for (const [k, v] of Object.entries(one.steps)) oneSteps[k] = { ...brief(v), broke: v.broke };
    return { twoCopies: { steps, recovery }, oneCopy: { steps: oneSteps, recovery: brief(one && one.recovery) } };
  },

  async spike(ctx, flows) {
    await ctx.infra.restartServer(TWO);
    const t0 = Date.now();
    const records = [];
    const onRecord = (r) => records.push(r);
    ctx.log('spike: 10 people for a minute, then 200 more within 10 s for a minute, then they leave…');
    await Promise.all([
      runUsers({ users: 10, seconds: sec(240), rampSec: 5, flows, onRecord, keep: false, shouldStop: ctx.stopRequested }),
      (async () => { await sleep(sec(60) * 1000); await runUsers({ users: 200, seconds: sec(60), rampSec: FAST ? 2 : 10, flows, onRecord, keep: false, shouldStop: ctx.stopRequested }); })(),
    ]);
    await removeLoadRequests(ctx);
    if (ctx.stopRequested()) return null;
    const before = summarize(records.filter((r) => r.t - t0 < sec(60) * 1000), sec(60));
    const during = summarize(records.filter((r) => r.t - t0 >= sec(60) * 1000 && r.t - t0 < sec(120) * 1000), sec(60));
    const after = summarize(records.filter((r) => r.t - t0 >= sec(150) * 1000), sec(90));
    ctx.log(`spike: before p95 ${before.pageMs.p95} ms · during p95 ${during.pageMs.p95} ms, errors ${during.errors} · after p95 ${after.pageMs.p95} ms`);
    if (during.errors) ctx.finding({ severity: 'high', title: 'Errors during a sudden rush of 200 visitors on two copies', detail: `${during.errors} failed requests (${during.errorKinds.join(', ')})`, fix: 'See the capacity items in the report.' });
    return { twoCopies: { before, during, after }, oneCopy: { before: brief(oneCopy(28, 'before')), during: brief(oneCopy(28, 'during')), after: brief(oneCopy(28, 'after')) } };
  },

  async crash(ctx, flows) {
    await ctx.infra.restartServer(TWO);
    const records = [];
    const run = runUsers({ users: 30, seconds: sec(120), rampSec: 5, flows, keep: false, onRecord: (r) => records.push(r), shouldStop: ctx.stopRequested });
    await sleep(sec(30) * 1000);
    const before = await ctx.infra.copyPids();
    const killedAt = Date.now();
    const killed = await ctx.infra.killCopy();
    ctx.log(`crash: copy ${killed} ended while 30 people browse…`);
    let backAfterMs = null;
    while (Date.now() - killedAt < 60000) {
      const now = await ctx.infra.copyPids();
      if (now.length >= 2 && !now.includes(killed)) { backAfterMs = Date.now() - killedAt; break; }
      await sleep(250);
    }
    await run;
    await removeLoadRequests(ctx);
    if (ctx.stopRequested()) return null;
    const failed = (r) => r.error || r.status >= 500;
    const around = records.filter((r) => r.t >= killedAt - 2000 && r.t < killedAt + 5000);
    const later = records.filter((r) => r.t >= killedAt + 5000);
    const result = {
      copiesBefore: before.length, killed, backAfterMs,
      requests: records.length, failedTotal: records.filter(failed).length,
      failedAtTheCrash: around.filter(failed).length, failedAfterwards: later.filter(failed).length,
      failedKinds: [...new Set(records.filter(failed).map((r) => r.error || `HTTP ${r.status}`))],
    };
    ctx.log(`crash: back after ${backAfterMs} ms; ${result.failedAtTheCrash} failed at the crash, ${result.failedAfterwards} afterwards, of ${result.requests}`);
    if (backAfterMs === null) ctx.finding({ severity: 'high', title: 'A crashed copy of the site is not started again', detail: JSON.stringify(result), fix: 'Check the PM2 settings (docs/LAUNCH.md step 5).' });
    if (result.failedAfterwards) ctx.finding({ severity: 'medium', title: 'Visits keep failing after one copy crashed', detail: JSON.stringify(result), fix: 'Read tests/output/qa/server.log around the crash.' });
    return result;
  },

  async settings(ctx) {
    await ctx.infra.restartServer(TWO);
    const db = await ctx.infra.db();
    const settings = await db.collection('sitesettings').findOne({});
    const original = (settings.contactInfo && settings.contactInfo.address) || 'Số 4A, ngõ 148 Hoàng Ngân, Hà Nội';
    ctx.checkpoint('settings: original address noted', { originalAddress: original });
    const owner = new Client();
    await owner.login(QA_ACCOUNTS.owner, QA_PASSWORD);
    // Both copies read the settings once, so each keeps them in memory
    await homeAnswers(8);
    const saved = await owner.post('/admin/thong-tin-cong-ty', company(settings, original + MARK));
    const stored = await db.collection('sitesettings').findOne({ _id: settings._id });
    const savedOk = (saved.status === 302 || saved.status === 303) && stored.contactInfo.address === original + MARK;
    const t0 = Date.now();
    // Until 5 rounds in a row of 4 visitors at once all see the new address (both copies)
    let streak = 0, firstSeenMs = null, allMs = null, rounds = 0;
    while (Date.now() - t0 < 120000) {
      const answers = await homeAnswers(4);
      rounds++;
      const seen = answers.filter((r) => r && r.text.includes(original + MARK)).length;
      if (seen && firstSeenMs === null) firstSeenMs = Date.now() - t0;
      if (seen === answers.length) { if (++streak >= 5) { allMs = Date.now() - t0; break; } } else streak = 0;
      await sleep(250);
    }
    // Put it back the same way, and wait until no copy shows the mark any more
    await owner.post('/admin/thong-tin-cong-ty', company(settings, original));
    const t1 = Date.now();
    let backMs = null; streak = 0;
    while (Date.now() - t1 < 120000) {
      const answers = await homeAnswers(4);
      if (answers.every((r) => r && !r.text.includes(MARK))) { if (++streak >= 5) { backMs = Date.now() - t1; break; } } else streak = 0;
      await sleep(250);
    }
    const restored = (await db.collection('sitesettings').findOne({ _id: settings._id })).contactInfo.address === original;
    const result = { savedOk, firstSeenMs, everyCopyMs: allMs, rounds, restored, restoredEverywhereMs: backMs, settingsMemorySeconds: 60 };
    ctx.log(`settings: saved ${savedOk}; first seen after ${firstSeenMs} ms, on every copy after ${allMs} ms; put back ${restored} (${backMs} ms)`);
    if (!savedOk) ctx.finding({ severity: 'medium', title: 'The settings save did not happen in the two-copies test', detail: JSON.stringify({ status: saved.status, location: saved.location }), fix: 'Check the test (the save must really happen, CLAUDE.md Lessons).' });
    else if (allMs === null || allMs > 75000) ctx.finding({ severity: 'medium', title: 'A settings save does not reach the other copy within a minute', detail: JSON.stringify(result), fix: 'Check SETTINGS_CACHE_SECONDS (lib/settings.js) on the live server.' });
    return result;
  },

  async logins(ctx) {
    const db = await ctx.infra.db();
    await db.collection('loginthrottles').deleteMany({});
    // A logged-in visitor's pages, 40 of them, 8 at a time (several connections, so both copies answer)
    const visitor = new Client();
    await visitor.login(QA_ACCOUNTS.customer(3), QA_PASSWORD);
    let stayed = 0;
    for (let i = 0; i < 5; i++) {
      const answers = await Promise.all(Array.from({ length: 8 }, () => visitor.get('/tai-khoan')));
      stayed += answers.filter((r) => r.status === 200).length;
    }
    // 5 wrong passwords at the same moment, from new visitors (spread over the copies), then the right one
    const email = QA_ACCOUNTS.customer(4);
    const wrong = await Promise.all(Array.from({ length: 5 }, () => new Client().post('/dang-nhap', { email, password: 'wrong-password-52' })));
    const right = await new Client().post('/dang-nhap', { email, password: QA_PASSWORD });
    const locked = right.status !== 303 && /quá nhiều lần|too many/i.test(right.text);
    await db.collection('loginthrottles').deleteMany({});
    const result = { pagesLoggedIn: stayed, pagesTried: 40, wrongAnswered: wrong.map((r) => r.status), lockedAfter5: locked };
    ctx.log(`logins: ${stayed}/40 pages stayed logged in; locked after 5 wrong passwords: ${locked}`);
    if (stayed < 40) ctx.finding({ severity: 'high', title: 'Logged-in visitors are logged out on the other copy', detail: JSON.stringify(result), fix: 'Sessions must be stored in MongoDB (connect-mongo), not in a copy\'s memory.' });
    if (!locked) ctx.finding({ severity: 'high', title: 'The wrong-password limit is not shared by the two copies', detail: JSON.stringify(result), fix: 'Keep the limit in MongoDB (lib/login-throttle.js).' });
    return result;
  },

  async pictures(ctx) {
    await ctx.infra.stopServer();
    const hadCache = existsSync(CACHE);
    if (hadCache) { if (existsSync(CACHE_SAVED)) rmSync(CACHE_SAVED, { recursive: true, force: true }); renameSync(CACHE, CACHE_SAVED); }
    ctx.checkpoint('pictures: cache moved aside', { cacheMoved: hadCache });
    try {
      await ctx.infra.startServer(TWO);
      const db = await ctx.infra.db();
      const errorsBefore = await errorTotal(db);
      const logFrom = statSync(SERVER_LOG).size;
      const urls = new Set();
      for (const p of ['/', '/giai-phap/stem-lab', '/san-pham', '/dich-vu', '/ve-mtg', '/giai-phap/du-an']) {
        const r = await new Client().get(p);
        // Paths only: a full address (a preview picture, http://localhost:3001/…) becomes its path
        for (const m of r.text.matchAll(/((?:https?:)?\/\/[^/\s"']+)?(\/[^\s"',]+\?w=\d+)/g)) urls.add(m[2].replace(/&amp;/g, '&'));
      }
      const list = [...urls].slice(0, 24);
      ctx.log(`pictures: ${list.length} resized pictures, asked for by 50 visitors at once with an empty cache…`);
      const t0 = Date.now();
      const answers = await Promise.all(Array.from({ length: 50 }, (_, i) => {
        const c = new Client();
        const accept = i % 2 ? 'image/avif,image/webp,*/*' : 'image/png,image/*,*/*'; // WebP and JPEG/PNG copies
        return Promise.all(list.map((u) => c.req(u, { headers: { accept } }).then((r) => ({ u, status: r.status, type: r.headers.get('content-type') || '' })).catch((e) => ({ u, status: 0, type: '', error: e.message }))));
      }));
      const flat = answers.flat();
      const bad = flat.filter((a) => a.status !== 200 || !/^image\//.test(a.type));
      const log = logSince(logFrom);
      const result = {
        pictures: list.length, requests: flat.length, failed: bad.length, failedExamples: bad.slice(0, 5),
        seconds: +((Date.now() - t0) / 1000).toFixed(1),
        copyProblemsInLog: (log.match(/Could not make a \d+px copy/g) || []).length,
        errorsLogged: (await errorTotal(db)) - errorsBefore,
      };
      ctx.log(`pictures: ${result.failed} of ${result.requests} failed; ${result.copyProblemsInLog} copy problems in the log; ${result.errorsLogged} errors logged`);
      if (!list.length) ctx.finding({ severity: 'low', title: 'The picture test found no resized pictures to ask for', detail: 'No ?w= addresses on the pages', fix: 'Check the page list in 52-two-copies.mjs.' });
      if (result.failed || result.errorsLogged) ctx.finding({ severity: 'medium', title: 'Pictures fail when two copies make them at the same moment', detail: JSON.stringify(result).slice(0, 600), fix: 'lib/images.js: make the copy under a name of its own, then rename it.' });
      else if (result.copyProblemsInLog) {
        // Windows refuses to replace a file the other copy has open (EPERM on rename); Linux, the live server's system,
        // replaces it without an error, so there this does not happen
        ctx.finding({ severity: 'low', title: 'On Windows, two copies making the same picture at once send the original instead', detail: `${result.copyProblemsInLog} "Could not make a … copy" lines (${process.platform}: the rename onto the copy the other site copy had just made was refused); every picture still arrived, the larger original for those visitors; no error logged. The live server runs Linux, which replaces the file without this error.`, fix: 'lib/images.js makeCopy: when the rename fails and the copy already exists, use it.' });
      }
      return result;
    } finally {
      await ctx.infra.stopServer();
      if (hadCache) restorePictureCache();
    }
  },
};

export const scenarios = [
  {
    id: 52,
    name: 'Two copies of the site, as on the live server: load, crash, shared settings and logins',
    types: ['Load', 'Stress', 'Spike', 'Resilience', 'Scalability'],
    async run(ctx) {
      const flows = makeFlows(publicPages());
      const parts = ctx.state.parts || {};
      for (const key of ['load', 'stress', 'spike', 'crash', 'settings', 'logins', 'pictures']) {
        if (parts[key]) continue; // finished before an interruption
        const result = await PARTS[key](ctx, flows);
        if (!result) { ctx.checkpoint(`${key} (interrupted, will be redone)`, { parts }); return 'paused'; }
        parts[key] = result;
        ctx.result(key, result);
        if (ctx.checkpoint(`${key} done`, { parts })) return 'paused';
      }
      await ctx.infra.restartServer({ small: false });
    },
    async cleanup(ctx) {
      restorePictureCache();
      await removeLoadRequests(ctx);
      const db = await ctx.infra.db();
      await db.collection('loginthrottles').deleteMany({});
      // A settings part cut off half-way: the address goes back to what it was
      const original = ctx.state.originalAddress;
      if (original) await db.collection('sitesettings').updateOne({ 'contactInfo.address': original + MARK }, { $set: { 'contactInfo.address': original } });
    },
  },
  {
    // 29's long day (one copy), on two copies: memory per copy each minute, to see whether either keeps growing
    id: 53,
    name: 'Long day on two copies: 30 people for 4 hours (endurance)',
    types: ['Endurance', 'Performance'],
    async run(ctx) {
      const flows = makeFlows(publicPages());
      const totalMin = FAST ? 3 : 240;
      const minutes = ctx.state.minutes || [];
      if (minutes.filter((m) => !m.gap).length >= totalMin) return;
      await ctx.infra.restartServer(TWO);
      const db = await ctx.infra.db();
      if (minutes.length) minutes.push({ gap: true, at: new Date().toISOString(), note: 'resumed after an interruption (server restarted)' });
      // Each copy keeps its place ("slot"); a copy that stops and is started again counts as a restart.
      // A restart of the whole server (resume) starts the slots afresh.
      let slots = [];
      let restarts = ctx.state.restarts || 0;
      const place = (copies) => {
        const pids = copies.map((c) => c.pid);
        const fresh = pids.filter((p) => !slots.includes(p));
        if (!slots.length) { slots = pids.slice(0, 2); return; }
        for (let i = 0; i < slots.length && fresh.length; i++) {
          if (!pids.includes(slots[i])) { slots[i] = fresh.shift(); restarts++; }
        }
      };
      let bucket = [];
      let minuteStart = Date.now();
      const done = () => minutes.filter((m) => !m.gap).length;
      const remaining = totalMin - done();
      ctx.log(`${remaining} minute(s) to go (${done()} done before)…`);
      let stopEarly = false;
      const ticker = setInterval(async () => {
        const recs = bucket; bucket = [];
        const s = summarize(recs, (Date.now() - minuteStart) / 1000); minuteStart = Date.now();
        const stats = await ctx.infra.stats();
        if (stats && stats.copies) place(stats.copies);
        const copies = slots.map((pid) => { const c = stats && stats.copies && stats.copies.find((x) => x.pid === pid); return c ? { pid, memMB: c.memMB, handles: c.handles } : null; });
        const sessions = await db.collection('sessions').countDocuments().catch(() => null);
        const conns = await db.admin().command({ serverStatus: 1 }).then((x) => x.connections.current).catch(() => null);
        minutes.push({ at: new Date().toISOString(), pages: s.pageViews, p50: s.pageMs.p50, p95: s.pageMs.p95, errors: s.errors, memMB: stats && stats.memMB, handles: stats && stats.handles, cpuSec: stats && stats.cpuSec, copies, restarts, sessions, mongoConnections: conns });
        if (ctx.checkpoint(`minute ${done()} of ${totalMin}`, { minutes, restarts })) stopEarly = true;
        if (done() % 15 === 0) { ctx.log(`minute ${done()}: p95 ${s.pageMs.p95} ms, memory ${copies.map((c) => (c ? c.memMB : '?')).join(' + ')} MB, restarts ${restarts}, sessions ${sessions}`); await removeLoadRequests(ctx); }
      }, 60000 / (FAST ? 6 : 1));
      await runUsers({ users: 30, seconds: (remaining * 60) / (FAST ? 6 : 1) + 2, rampSec: 20, flows, keep: false, onRecord: (r) => bucket.push(r), shouldStop: () => stopEarly || ctx.stopRequested() });
      clearInterval(ticker);
      await removeLoadRequests(ctx);
      if (done() < totalMin) return 'paused';

      const real = minutes.filter((m) => !m.gap);
      const firstHour = real.slice(5, 65); const lastHour = real.slice(-60);
      const avg = (a, f) => { const v = a.map(f).filter((x) => typeof x === 'number'); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; };
      const copyMem = (i) => (m) => m.copies && m.copies[i] ? m.copies[i].memMB : null;
      const perCopy = [0, 1].map((i) => ({
        memFirstHourMB: avg(firstHour, copyMem(i)),
        memLastHourMB: avg(lastHour, copyMem(i)),
        memPeakMB: Math.max(0, ...real.map(copyMem(i)).filter((x) => typeof x === 'number')),
        // still growing at the end? the last 30 minutes against the 30 before
        last30VsBeforePct: real.length >= 60 ? Math.round((100 * (avg(real.slice(-30), copyMem(i)) - avg(real.slice(-60, -30), copyMem(i)))) / Math.max(1, avg(real.slice(-60, -30), copyMem(i)))) : null,
      }));
      const trend = {
        memFirstHourMB: avg(firstHour, (m) => m.memMB), memLastHourMB: avg(lastHour, (m) => m.memMB),
        p95FirstHour: avg(firstHour, (m) => m.p95), p95LastHour: avg(lastHour, (m) => m.p95),
        sessionsEnd: real[real.length - 1].sessions, errors: real.reduce((s, m) => s + (m.errors || 0), 0),
        restarts, perCopy, gaps: minutes.filter((m) => m.gap).length,
        oneCopy: oneCopy(29, 'trend'),
      };
      ctx.result('trend', trend);
      ctx.log(`two copies, 4 hours: memory ${perCopy.map((c) => `${c.memFirstHourMB} → ${c.memLastHourMB} MB`).join(' and ')}, p95 ${trend.p95FirstHour} → ${trend.p95LastHour} ms, errors ${trend.errors}, restarts ${restarts}`);
      if (trend.errors) ctx.finding({ severity: 'medium', title: 'Errors during the 4-hour run on two copies', detail: `${trend.errors} failed requests over ${real.length} minutes`, fix: 'Read tests/output/qa/server.log and the minutes in progress.json (step 53).' });
      if (restarts) ctx.finding({ severity: 'high', title: 'A copy of the site stopped during the 4-hour run', detail: `${restarts} restart(s); PM2 would start it again, but its visitors saw errors meanwhile`, fix: 'Read tests/output/qa/server.log around the restart.' });
      if (trend.p95FirstHour && trend.p95LastHour > 1.5 * trend.p95FirstHour) ctx.finding({ severity: 'medium', title: 'Pages get slower over a long day on two copies', detail: `p95 ${trend.p95FirstHour} ms in the first hour, ${trend.p95LastHour} ms in the last`, fix: 'Look for something that grows over time (memory, sessions, open connections).' });
      perCopy.forEach((c, i) => {
        if (c.memPeakMB > 450 || (c.last30VsBeforePct !== null && c.last30VsBeforePct > 10)) ctx.finding({ severity: 'medium', title: `Copy ${i + 1} of the site keeps using more memory over a long day`, detail: `${c.memFirstHourMB} MB in the first hour, ${c.memLastHourMB} MB in the last, peak ${c.memPeakMB} MB of its 512 MB; last 30 minutes ${c.last30VsBeforePct}% above the 30 before`, fix: 'Look for a memory leak; on the live server PM2 can restart a copy above a memory limit (max_memory_restart).' });
      });
      await ctx.infra.restartServer({ small: false });
    },
    cleanup: removeLoadRequests,
  },
];
