// Runs server.js as several copies on one port, the way PM2's cluster mode runs the live site (docs/LAUNCH.md:
// `pm2 start server.js -i 2`): Node's cluster module, visits handed out in turn (round-robin, as on the live Linux
// server; Windows would otherwise let the system choose), and a copy that stops is started again.
//   QA_COPIES       how many copies (default 2)
//   QA_COPY_ARGS    Node options for each copy, e.g. "--max-old-space-size=512" (a "small server")
//   QA_AFFINITY     Windows processor mask for the whole group, e.g. 3 = cores 0 and 1. Set on this starter before
//                   the copies start, so they inherit it (Windows passes a process's mask on to the ones it starts).
// Used only by the test campaign (tests/qa/lib/infra.mjs); the copies' process ids are read from Windows there.
const cluster = require('node:cluster');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

cluster.schedulingPolicy = cluster.SCHED_RR; // must be set before the first fork

const copies = Math.max(1, Number(process.env.QA_COPIES) || 2);
const execArgv = (process.env.QA_COPY_ARGS || '').split(' ').filter(Boolean);

if (process.env.QA_AFFINITY) {
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${process.pid}).ProcessorAffinity = ${Number(process.env.QA_AFFINITY)}`]);
}

cluster.setupPrimary({ exec: path.join(__dirname, '..', '..', '..', 'server.js'), execArgv });

let stopping = false;
for (let i = 0; i < copies; i++) cluster.fork();
cluster.on('exit', (worker, code, signal) => {
  if (stopping) return;
  console.log(`[copies] copy ${worker.process.pid} stopped (${signal || code}); starting another`);
  cluster.fork();
});
const stop = () => {
  stopping = true;
  for (const w of Object.values(cluster.workers)) w.process.kill();
  setTimeout(() => process.exit(0), 500).unref();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
