#!/usr/bin/env node
/**
 * Dev supervisor: checks Prisma migration status, then runs `next dev` and
 * restarts it whenever its process tree exceeds MAX_MEMORY_MB (default 4096).
 *
 * Usage: npm run dev:managed -- [--migrate] [-p 3001]
 *
 *   --migrate            apply pending migrations (`prisma migrate deploy`, then
 *                        `prisma generate`) before starting. Same as MIGRATE_ON_START=1.
 *                        Without it pending migrations are only reported, never applied,
 *                        because DATABASE_URL may point at a shared or production database.
 *                        The database host is printed before anything is applied.
 *
 * Env: MAX_MEMORY_MB, MEMORY_CHECK_MS (default 15000), MIGRATE_ON_START=1
 *
 * Migrations use `prisma migrate deploy` (applies committed migrations only,
 * never creates or resets). Writing a new migration is still `npm run db:migrate`.
 *
 * Restarts: a crashed or memory-killed `next dev` is restarted with exponential
 * backoff (3s doubling to 60s). The backoff resets once a run lasts 60s. After 5
 * consecutive runs that each ended within 60s the supervisor gives up and exits.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync, execFileSync } = require('child_process');

const isWin = process.platform === 'win32';
const MAX_MB = Number(process.env.MAX_MEMORY_MB || 4096);
const CHECK_MS = Number(process.env.MEMORY_CHECK_MS || 15000);
const argv = process.argv.slice(2);
const MIGRATE = argv.includes('--migrate') || process.env.MIGRATE_ON_START === '1';
const devArgs = argv.filter((a) => a !== '--migrate');
const npx = isWin ? 'npx.cmd' : 'npx';

const BACKOFF_MIN_MS = 3000;
const BACKOFF_MAX_MS = 60000;
const STABLE_MS = 60000; // a run this long counts as healthy and resets the backoff
const MAX_RAPID_FAILURES = 5;
const MEMORY_QUERY_TIMEOUT_MS = 10000;
const STATUS_TIMEOUT_MS = 60000;

let child = null;
let startedAt = 0;
let stopping = false;
let restarting = false;
let rapidFailures = 0;
let backoffMs = BACKOFF_MIN_MS;
let memoryWarned = false;

function log(msg) {
  console.log(`[dev-supervisor] ${msg}`);
}

function run(args) {
  return spawnSync(npx, args, { stdio: 'inherit', shell: isWin });
}

// ---------------------------------------------------------------- migrations

function readDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  // Prisma loads .env itself; read it the same way just to show where it points.
  for (const file of ['.env', path.join('prisma', '.env')]) {
    try {
      const text = fs.readFileSync(path.join(process.cwd(), file), 'utf8');
      const m = text.match(/^\s*DATABASE_URL\s*=\s*(.+)$/m);
      if (m) return m[1].trim().replace(/^['"]|['"]$/g, '');
    } catch {}
  }
  return null;
}

/** host[:port]/database only, never the user or password. */
function databaseLabel() {
  const url = readDatabaseUrl();
  if (!url) return 'unknown (DATABASE_URL not found)';
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? `:${u.port}` : ''}${u.pathname}`;
  } catch {
    // Unparseable URL (e.g. unescaped characters): keep only what follows the last "@"
    return url.slice(url.lastIndexOf('@') + 1).split(/[?#]/)[0] || 'unknown';
  }
}

/** Names listed under Prisma's "have not yet been applied" heading. */
function pendingMigrationNames(output) {
  const lines = output.split(/\r?\n/).map((l) => l.trim());
  const start = lines.findIndex((l) => PENDING_RE.test(l));
  const names = [];
  for (let i = start + 1; start >= 0 && i < lines.length; i++) {
    if (/^\d{14}_\S+$/.test(lines[i])) names.push(lines[i]);
    else if (lines[i] && names.length) break;
  }
  return names;
}

const PENDING_RE = /have not (yet )?(been )?applied/i;
const UP_TO_DATE_RE = /database schema is up to date/i;

function migrateIfNeeded() {
  log(`database: ${databaseLabel()}`);
  const status = spawnSync(npx, ['prisma', 'migrate', 'status'], {
    encoding: 'utf8',
    shell: isWin,
    timeout: STATUS_TIMEOUT_MS,
  });
  const output = `${status.stdout || ''}\n${status.stderr || ''}`.trim();

  if (status.status === 0 || UP_TO_DATE_RE.test(output)) {
    log('database is up to date');
    return;
  }

  if (!status.error && PENDING_RE.test(output)) {
    const names = pendingMigrationNames(output);
    log(`${names.length || 'some'} pending migration(s)${names.length ? `: ${names.join(', ')}` : ''}`);
    if (!MIGRATE) {
      log('not applying them automatically. To apply, run one of:');
      log('  npx prisma migrate deploy');
      log('  npm run dev:managed -- --migrate   (or set MIGRATE_ON_START=1)');
      log('starting the app without them');
      return;
    }
    log(`--migrate given: running prisma migrate deploy against ${databaseLabel()}`);
    const deploy = run(['prisma', 'migrate', 'deploy']);
    if (deploy.status !== 0) {
      log('migrate deploy failed; starting the app anyway');
      return;
    }
    // Child is not running yet, so the query engine file is not locked.
    run(['prisma', 'generate']);
    return;
  }

  // Not "up to date" and not "pending": connection problem, failed/diverged history, timeout...
  const reason = status.error ? status.error.message : output.split(/\r?\n/).slice(-15).join('\n');
  log('could not determine migration status; NOT running migrate deploy. Output:');
  console.log(reason);
  log('starting the app anyway');
}

// ------------------------------------------------------------------- memory

function treeMemoryMB(rootPid) {
  try {
    if (isWin) {
      const script =
        `$all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize;` +
        `$ids = @(${rootPid}); $i = 0;` +
        `while ($i -lt $ids.Count) { $p = $ids[$i]; $i++; $all | Where-Object { $_.ParentProcessId -eq $p } | ForEach-Object { $ids += $_.ProcessId } };` +
        `($all | Where-Object { $ids -contains $_.ProcessId } | Measure-Object WorkingSetSize -Sum).Sum`;
      const out = execFileSync('powershell', ['-NoProfile', '-Command', script], {
        encoding: 'utf8',
        timeout: MEMORY_QUERY_TIMEOUT_MS,
        windowsHide: true,
      });
      const bytes = out.trim() === '' ? 0 : Number(out.trim());
      if (!Number.isFinite(bytes)) throw new Error(`unexpected output: ${out.trim().slice(0, 80)}`);
      return bytes / 1024 / 1024;
    }
    const out = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss='], {
      encoding: 'utf8',
      timeout: MEMORY_QUERY_TIMEOUT_MS,
    });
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
  } catch (err) {
    if (!memoryWarned) {
      memoryWarned = true;
      log(`memory measurement failed (${err.message}); the memory limit is not enforced while it fails (reported once)`);
    }
    return null;
  }
}

function killTree(pid) {
  try {
    if (isWin) execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-pid, 'SIGKILL');
  } catch {}
}

// ----------------------------------------------------------------- lifecycle

/**
 * Called when the current run has ended abnormally (crash or memory kill).
 * Returns the delay before the next start, or null once too many runs in a row were short.
 */
function nextRestartDelay() {
  if (Date.now() - startedAt >= STABLE_MS) {
    rapidFailures = 0;
    backoffMs = BACKOFF_MIN_MS;
  }
  rapidFailures++;
  if (rapidFailures >= MAX_RAPID_FAILURES) return null;
  const delay = backoffMs;
  backoffMs = Math.min(backoffMs * 2, BACKOFF_MAX_MS);
  return delay;
}

function giveUp(why) {
  log(`${why}: ${MAX_RAPID_FAILURES} runs in a row ended within ${STABLE_MS / 1000}s. Giving up; fix the cause and run again.`);
  process.exit(1);
}

function start() {
  const proc = spawn(npx, ['next', 'dev', '--turbopack', ...devArgs], {
    stdio: 'inherit',
    shell: isWin,
    detached: !isWin,
  });
  child = proc;
  startedAt = Date.now();
  proc.on('exit', (code) => {
    // A late exit from an older child must not clear or restart the current one.
    if (child !== proc) return;
    child = null;
    if (stopping) return process.exit(0);
    if (restarting) return;
    const delay = nextRestartDelay();
    if (delay === null) return giveUp(`next dev keeps exiting (last code ${code})`);
    log(`next dev exited (code ${code}); restarting in ${delay / 1000}s`);
    setTimeout(start, delay);
  });
}

function restart(reason) {
  if (!child || restarting) return;
  const delay = nextRestartDelay();
  log(reason);
  killTree(child.pid);
  if (delay === null) return giveUp('memory limit keeps being exceeded (raise MAX_MEMORY_MB?)');
  restarting = true;
  log(`restarting in ${delay / 1000}s`);
  setTimeout(() => {
    restarting = false;
    start();
  }, delay);
}

migrateIfNeeded();
start();

setInterval(() => {
  if (!child || restarting) return;
  const mb = treeMemoryMB(child.pid);
  if (mb !== null && mb > MAX_MB) restart(`memory ${Math.round(mb)} MB exceeds ${MAX_MB} MB, restarting next dev`);
}, CHECK_MS);

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    stopping = true;
    if (child) killTree(child.pid);
    else process.exit(0);
  });
}
