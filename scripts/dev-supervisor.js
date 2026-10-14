#!/usr/bin/env node
/**
 * Dev supervisor: applies pending Prisma migrations, then runs `next dev` and
 * restarts it whenever its process tree exceeds MAX_MEMORY_MB (default 4096).
 *
 * Usage: npm run dev:managed [-- -p 3001]
 *
 * Env: MAX_MEMORY_MB, MEMORY_CHECK_MS (default 15000)
 * Migrations use `prisma migrate deploy` (applies committed migrations only,
 * never creates or resets). Writing a new migration is still `npm run db:migrate`.
 */
const { spawn, spawnSync, execFileSync } = require('child_process');

const isWin = process.platform === 'win32';
const MAX_MB = Number(process.env.MAX_MEMORY_MB || 4096);
const CHECK_MS = Number(process.env.MEMORY_CHECK_MS || 15000);
const devArgs = process.argv.slice(2);
const npx = isWin ? 'npx.cmd' : 'npx';

let child = null;
let stopping = false;
let restarting = false;

function log(msg) {
  console.log(`[dev-supervisor] ${msg}`);
}

function run(args) {
  return spawnSync(npx, args, { stdio: 'inherit', shell: isWin });
}

function migrateIfNeeded() {
  const status = spawnSync(npx, ['prisma', 'migrate', 'status'], { encoding: 'utf8', shell: isWin });
  if (status.status === 0) {
    log('database is up to date');
    return;
  }
  log('pending migrations detected, running prisma migrate deploy');
  const deploy = run(['prisma', 'migrate', 'deploy']);
  if (deploy.status !== 0) {
    log('migrate deploy failed; starting the app anyway');
    return;
  }
  // Child is not running yet, so the query engine file is not locked.
  run(['prisma', 'generate']);
}

function treeMemoryMB(rootPid) {
  try {
    if (isWin) {
      const script =
        `$all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize;` +
        `$ids = @(${rootPid}); $i = 0;` +
        `while ($i -lt $ids.Count) { $p = $ids[$i]; $i++; $all | Where-Object { $_.ParentProcessId -eq $p } | ForEach-Object { $ids += $_.ProcessId } };` +
        `($all | Where-Object { $ids -contains $_.ProcessId } | Measure-Object WorkingSetSize -Sum).Sum`;
      const out = execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
      return Number(out.trim()) / 1024 / 1024;
    }
    const out = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss='], { encoding: 'utf8' });
    const rows = out.trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
    const ids = new Set([rootPid]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const [pid, ppid] of rows) {
        if (ids.has(ppid) && !ids.has(pid)) {
          ids.add(pid);
          grew = true;
        }
      }
    }
    return rows.filter(([pid]) => ids.has(pid)).reduce((s, r) => s + r[2], 0) / 1024;
  } catch {
    return 0;
  }
}

function killTree(pid) {
  try {
    if (isWin) execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-pid, 'SIGKILL');
  } catch {}
}

function start() {
  child = spawn(npx, ['next', 'dev', '--turbopack', ...devArgs], {
    stdio: 'inherit',
    shell: isWin,
    detached: !isWin,
  });
  child.on('exit', (code) => {
    child = null;
    if (stopping) return process.exit(0);
    if (restarting) return;
    log(`next dev exited (code ${code}); restarting in 3s`);
    setTimeout(start, 3000);
  });
}

function restart(reason) {
  if (!child || restarting) return;
  restarting = true;
  log(reason);
  const pid = child.pid;
  killTree(pid);
  setTimeout(() => {
    restarting = false;
    start();
  }, 3000);
}

migrateIfNeeded();
start();

setInterval(() => {
  if (!child || restarting) return;
  const mb = treeMemoryMB(child.pid);
  if (mb > MAX_MB) restart(`memory ${Math.round(mb)} MB exceeds ${MAX_MB} MB, restarting next dev`);
}, CHECK_MS);

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    stopping = true;
    if (child) killTree(child.pid);
    else process.exit(0);
  });
}
