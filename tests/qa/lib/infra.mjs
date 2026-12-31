// The campaign's own environment, apart from the owner's site and data:
//  - MongoDB on :27018 (data in tests/output/qa/mongo-data), database mtglobal_qa;
//  - the site on :3001 using it (optionally as a "small server": 1 CPU core, 512 MB of memory);
//  - the content (pages, products, projects, news, partners, services, settings) copied once from the dev
//    database, which is only read; users and requests are made up for the tests (no real personal data).
import { spawn, execFileSync, execFile } from 'node:child_process';
import { existsSync, mkdirSync, createWriteStream, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { MongoClient } from 'mongodb';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const QA_DIR = path.join(ROOT, 'tests', 'output', 'qa');
export const PROGRESS = path.join(QA_DIR, 'progress.json');
export const PAUSE_FILE = path.join(QA_DIR, 'PAUSE');
const MONGO_DATA = path.join(QA_DIR, 'mongo-data');
const MONGOD = 'C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe';
export const QA_MONGO = 'mongodb://127.0.0.1:27018';
export const QA_DB = 'mtglobal_qa';
const DEV_URI = 'mongodb://127.0.0.1:27017';
const DEV_DB = 'mtglobal_db';
export const PORT = 3001;
export const BASE = `http://localhost:${PORT}`;
export const QA_PASSWORD = 'qa-Secret-2026';
const QA_SESSION_SECRET = 'qa-session-secret';
// The made-up owner and admin have two-step login on with this fixed app key (lib/two-factor.js), so the campaign
// can type their codes (twoStepCode in http.mjs)
export const QA_TWO_STEP_SECRET = 'KRUGKIDROVUWG2ZAMJZG653OEBTG66BA';

async function ensureStaffTwoStep(db) {
  const twoFactor = createRequire(import.meta.url)('../../../lib/two-factor.js');
  twoFactor.init(QA_SESSION_SECRET); // the same key the QA site locks app keys with
  const { QA_ACCOUNTS } = await import('./data.mjs');
  await db.collection('users').updateMany(
    { email: { $in: [QA_ACCOUNTS.owner, QA_ACCOUNTS.admin] }, 'twoFactor.enabledAt': { $exists: false } },
    { $set: { twoFactor: { secret: twoFactor.seal(QA_TWO_STEP_SECRET), enabledAt: new Date(), backupCodes: [], lastStep: null } } },
  );
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Process ids of the QA site and database, so a run that was killed can be cleaned up by the next one
const PIDS = path.join(QA_DIR, 'pids.json');
const readPids = () => { try { return JSON.parse(readFileSync(PIDS, 'utf8')); } catch { return {}; } };
const writePid = (k, pid) => { const p = readPids(); if (pid) p[k] = pid; else delete p[k]; writeFileSync(PIDS, JSON.stringify(p)); };
function killPid(pid) { try { execFileSync('taskkill', ['/PID', String(pid), '/F', '/T'], { stdio: 'ignore' }); } catch { /* not running */ } }

let mongod = null;
let server = null;
let serverSmall = false;
let serverCopies = 1;
let client = null;

async function mongoUp() {
  const c = new MongoClient(QA_MONGO, { serverSelectionTimeoutMS: 800 });
  try { await c.connect(); await c.db('admin').command({ ping: 1 }); return true; } catch { return false; } finally { await c.close().catch(() => {}); }
}
async function siteUp() { try { return (await fetch(`${BASE}/health`)).ok; } catch { return false; } }

export const infra = {
  get small() { return serverSmall; },
  get serverPid() { return server && server.pid; },

  async db() {
    if (!client) { client = new MongoClient(QA_MONGO, { serverSelectionTimeoutMS: 3000 }); await client.connect(); }
    return client.db(QA_DB);
  },

  async startMongo() {
    if (await mongoUp()) return;
    mkdirSync(MONGO_DATA, { recursive: true });
    mongod = spawn(MONGOD, ['--port', '27018', '--bind_ip', '127.0.0.1', '--dbpath', MONGO_DATA, '--quiet'], { stdio: ['ignore', 'ignore', 'pipe'] });
    writePid('mongod', mongod.pid);
    for (let i = 0; i < 60; i++) { await sleep(250); if (await mongoUp()) return; }
    throw new Error('QA MongoDB did not start on :27018');
  },
  async stopMongo() {
    if (client) { await client.close().catch(() => {}); client = null; }
    const c = new MongoClient(QA_MONGO, { serverSelectionTimeoutMS: 1500 });
    try { await c.connect(); await c.db('admin').command({ shutdown: 1, force: true }); } catch { /* shutting down closes the socket */ } finally { await c.close().catch(() => {}); }
    for (let i = 0; i < 40 && (await mongoUp()); i++) await sleep(250);
    mongod = null; writePid('mongod', null);
  },

  /** The site on :3001 against the QA database. small: 1 CPU core and 512 MB, like a small cloud server.
   *  copies: 2 runs it as two copies on one port, as PM2 does on the live server (tests/qa/lib/copies.cjs); "small"
   *  is then 2 CPU cores for the whole group (the recommended 2 vCPU server) and 512 MB per copy, and the settings
   *  memory lasts 60 s as on the live server (lib/settings.js), so a save reaches the other copy. */
  async startServer({ small = false, copies = 1, env = {} } = {}) {
    if (await siteUp()) {
      if (server) return;
      throw new Error(`Port ${PORT} is already used by another server (npm test running?). Stop it first.`);
    }
    const log = createWriteStream(path.join(QA_DIR, 'server.log'), { flags: 'a' });
    const args = copies > 1 ? [path.join(ROOT, 'tests', 'qa', 'lib', 'copies.cjs')] : small ? ['--max-old-space-size=512', 'server.js'] : ['server.js'];
    if (copies > 1) {
      env = {
        QA_COPIES: String(copies), QA_COPY_ARGS: small ? '--max-old-space-size=512' : '', QA_AFFINITY: small ? String(2 ** copies - 1) : '',
        SETTINGS_CACHE_SECONDS: '60', ...env,
      };
    }
    server = spawn(process.execPath, args, {
      cwd: ROOT,
      env: {
        ...process.env, PORT: String(PORT), MONGO_URI: `${QA_MONGO}/${QA_DB}`, SESSION_SECRET: QA_SESSION_SECRET,
        GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', GOOGLE_OAUTH_TEST_URL: 'http://localhost:3002', GOOGLE_REDIRECT_URL: '',
        CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '', CLOUDINARY_URL: '',
        TWO_STEP_TEST_REUSE: '1', // the made-up staff log in often: one two-step code may be reused (lib/two-factor.js)
        // Emails (new requests, error alerts) are written to a folder, never sent, even if .env has an SMTP account:
        // the scans post hundreds of made-up requests
        MAIL_TEST_DIR: path.join(QA_DIR, 'mail'), ALERT_EMAIL_TO: 'qa-alerts@example.com',
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout.pipe(log); server.stderr.pipe(log);
    writePid('server', server.pid);
    serverSmall = small;
    serverCopies = copies;
    if (small && copies === 1) {
      // One CPU core for the whole process (Windows processor affinity); two copies set theirs in copies.cjs
      execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${server.pid}).ProcessorAffinity = 1`]);
    }
    for (let i = 0; i < 80; i++) {
      await sleep(250);
      if (await siteUp()) {
        if (copies === 1) return;
        // Every copy up, not only the first one
        for (let j = 0; j < 80; j++) { if ((await this.copyPids()).length >= copies) return; await sleep(250); }
        throw new Error(`Only some of the ${copies} copies started (see tests/output/qa/server.log)`);
      }
    }
    throw new Error('QA site did not start on :3001 (see tests/output/qa/server.log)');
  },
  async stopServer() {
    if (!server) return;
    const s = server; server = null; writePid('server', null);
    if (serverCopies > 1) killPid(s.pid); // the starter and its copies together (taskkill /T)
    else s.kill();
    serverCopies = 1;
    for (let i = 0; i < 40 && (await siteUp()); i++) await sleep(250);
    void s;
  },
  get copies() { return serverCopies; },
  /** Process ids of the running copies (two-copies mode), from Windows: the node processes the starter started */
  copyPids() {
    if (!server || serverCopies === 1) return Promise.resolve([]);
    const cmd = `(Get-CimInstance Win32_Process -Filter "ParentProcessId=${server.pid} AND Name='node.exe'").ProcessId`;
    return new Promise((resolve) => {
      execFile('powershell.exe', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }, (err, out) => resolve(err ? [] : out.split(/\s+/).filter(Boolean).map(Number)));
    });
  },
  /** Ends one copy at once, as a crash would; the starter starts another. Returns its process id. */
  async killCopy() {
    const [pid] = await this.copyPids();
    if (pid) { try { execFileSync('taskkill', ['/PID', String(pid), '/F'], { stdio: 'ignore' }); } catch { /* already gone */ } }
    return pid;
  },
  async restartServer(opts) { await this.stopServer(); await this.startServer(opts); },

  /** Memory (MB), CPU seconds and open handles of the site process (asynchronous: never blocks a load run).
   *  Memory is the process's own committed memory: the working set jumps around because Windows trims it. */
  stats() {
    if (!server) return Promise.resolve(null);
    const pid = server.pid;
    if (serverCopies > 1) {
      // Two copies: the starter plus each copy, added up; `copies` holds each copy's own numbers
      return new Promise((resolve) => {
        const cmd = `$ids = @(${pid}) + @((Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid} AND Name='node.exe'").ProcessId); Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.PrivateMemorySize64) $($_.TotalProcessorTime.TotalSeconds) $($_.Handles)" }`;
        execFile('powershell.exe', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }, (err, out) => {
          if (err) return resolve(null);
          const rows = out.trim().split(/\r?\n/).map((l) => l.trim().split(' ')).filter((v) => v.length === 4)
            .map((v) => ({ pid: +v[0], memMB: Math.round(+v[1] / 1048576), cpuSec: +(+v[2]).toFixed(2), handles: +v[3] }));
          if (!rows.length) return resolve(null);
          const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
          resolve({ memMB: sum('memMB'), cpuSec: +sum('cpuSec').toFixed(2), handles: sum('handles'), copies: rows.filter((r) => r.pid !== pid) });
        });
      });
    }
    return new Promise((resolve) => {
      const cmd = `$p = Get-Process -Id ${pid}; "$($p.PrivateMemorySize64) $($p.TotalProcessorTime.TotalSeconds) $($p.Handles)"`;
      execFile('powershell.exe', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }, (err, out) => {
        if (err) return resolve(null);
        const v = out.trim().split(' ');
        resolve({ memMB: Math.round(+v[0] / 1048576), cpuSec: +(+v[1]).toFixed(2), handles: +v[2] });
      });
    });
  },

  /** Copies the content once, and makes the test accounts and requests */
  async seed() {
    const db = await this.db();
    if (await db.collection('qa_meta').findOne({ _id: 'seeded' })) return false;
    const dev = new MongoClient(DEV_URI, { serverSelectionTimeoutMS: 3000 });
    await dev.connect();
    try {
      const src = dev.db(DEV_DB);
      for (const { name } of await src.listCollections().toArray()) {
        if (['sessions', 'users', 'quoterequests'].includes(name)) continue;
        const docs = await src.collection(name).find({}).toArray();
        await db.collection(name).deleteMany({});
        if (docs.length) await db.collection(name).insertMany(docs);
        // same indexes as the original
        for (const ix of await src.collection(name).indexes()) {
          if (ix.name === '_id_') continue;
          const { key, name: n, v, ns, ...opts } = ix; void v; void ns;
          await db.collection(name).createIndex(key, { name: n, ...opts }).catch(() => {});
        }
      }
    } finally { await dev.close(); }
    await db.collection('qa_meta').insertOne({ _id: 'seeded', at: new Date() });
    return true;
  },

  async start({ small = false } = {}) {
    // Left over from a run that was killed: its site server (its database is reused)
    const old = readPids();
    if (old.server) { killPid(old.server); writePid('server', null); await sleep(500); }
    // The campaign itself (simulated visitors) keeps off CPU cores 0 and 1, which a "small server" run gets to itself
    // (one copy: core 0; two copies: cores 0 and 1)
    try { execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${process.pid}).ProcessorAffinity = ${2 ** Math.min(32, (await import('node:os')).cpus().length) - 4}`]); } catch { /* keep all cores */ }
    await this.startMongo();
    await this.startServer({ small });
    await this.seed();
    const db = await this.db();
    if (!(await db.collection('qa_meta').findOne({ _id: 'accounts' }))) {
      // Accounts go through the real sign-up (passwords hashed by the site); roles set afterwards
      const { makeAccounts, makeRequests } = await import('./data.mjs');
      await makeAccounts(this);
      await makeRequests(this);
      await db.collection('qa_meta').insertOne({ _id: 'accounts', at: new Date() });
    }
    await ensureStaffTwoStep(db);
  },
  async shutdown() {
    await this.stopServer();
    await this.stopMongo();
  },
};
