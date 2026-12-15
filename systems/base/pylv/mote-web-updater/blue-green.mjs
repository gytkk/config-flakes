import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { dirname, join } from 'node:path';

const { MOTE_WEB_STATE_DIR: dir, MOTE_WEB_IMAGE_REPO: repo, MOTE_WEB_ORIGIN: origin, XDG_RUNTIME_DIR: runtime } = process.env;
const { MOTE_WEB_PORT: port = '4180', MOTE_WEB_BLUE_PORT: blue = '4181', MOTE_WEB_GREEN_PORT: green = '4182' } = process.env;
const ports = { blue, green };
const host = '127.0.0.1';
const action = process.argv[2];
if (!dir?.startsWith('/') || !/^https:\/\/(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*(?::[1-9]\d*)?$/.test(origin) ||
    new URL(origin).origin !== origin || new URL(origin).hostname.endsWith('.localhost') ||
    !/^[a-z0-9][a-z0-9.-]*(?::\d+)?(?:\/[a-z0-9][a-z0-9._-]*)+$/.test(repo) ||
    new Set([port, blue, green]).size !== 3 || [port, blue, green].some(p => !/^[1-9]\d{0,4}$/.test(p) || +p > 65535)) {
  throw Error('Invalid frontend state directory, origin, image repository or ports');
}
const route = join(dir, 'route.json');
function pinned(image) {
  const prefix = repo + '@sha256:';
  return typeof image === 'string' && image.startsWith(prefix) && /^[a-f0-9]{64}$/.test(image.slice(prefix.length));
}
function load() {
  const state = JSON.parse(readFileSync(route, 'utf8'));
  for (const item of [state.active, ...(state.previous ? [state.previous] : [])]) {
    if (!Object.hasOwn(ports, item.slot) || ports[item.slot] !== item.port || !pinned(item.image) || item.origin !== origin) {
      throw Error('Saved frontend does not match the configured slots');
    }
  }
  if (state.active.slot === state.previous?.slot) throw Error('Duplicate slot');
  return state;
}
function save(file, state) {
  writeFileSync(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

// Only the static server is reachable. Never pass browser credentials or Access headers downstream.
function proxy(req, res, preview) {
  if (!['GET', 'HEAD'].includes(req.method) || !req.url.startsWith('/') || /^\/api(?:[/?]|$)/.test(req.url)) {
    res.writeHead(404).end();
    return;
  }
  function fail() {
    if (res.headersSent) res.destroy();
    else res.writeHead(502, { 'cache-control': 'no-store' }).end();
  }
  try {
    const active = preview ?? load().active;
    const upstream = request({ host, port: active.port, path: req.url, method: req.method }, response => {
      const headers = { 'x-mote-slot': active.slot };
      for (const [name, value] of Object.entries(response.headers)) {
        if (!['connection', 'keep-alive', 'transfer-encoding', 'set-cookie', 'x-mote-slot'].includes(name)) headers[name] = value;
      }
      res.writeHead(response.statusCode, headers);
      response.on('error', fail).pipe(res);
    });
    upstream.setTimeout(10000, () => upstream.destroy());
    res.on('close', () => upstream.destroy());
    upstream.on('error', fail).end();
  } catch { fail(); }
}

function command(binary, args, env = process.env) {
  const result = spawnSync(binary, args, { env, encoding: 'utf8', timeout: 90000, killSignal: 'SIGKILL' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${binary} ${args[0]} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}
async function serving(endpoint, slot) {
  try {
    const get = path => fetch(`http://${host}:${endpoint}${path}`, { redirect: 'error', signal: AbortSignal.timeout(3000) });
    const [page, config] = await Promise.all([get('/'), get('/_mote/config.json')]);
    return [page, config].every(r => r.status === 200 && (!slot || r.headers.get('x-mote-slot') === slot)) &&
      page.headers.get('content-type')?.startsWith('text/html') && (await page.text()).length > 0 &&
      (await config.json()).hostedOrigin === origin;
  } catch { return false; }
}
async function verified(item) {
  const [info] = JSON.parse(command('docker', ['inspect', `mote-web-${item.slot}-frontend-1`]));
  const bindings = info.NetworkSettings?.Ports?.['8080/tcp'];
  return info.Config.Image === item.image && info.State.Running && info.State.Health?.Status === 'healthy' &&
    bindings?.length === 1 && bindings[0].HostIp === host && bindings[0].HostPort === item.port && await serving(item.port);
}
async function start(item, recreate = false) {
  command('docker', ['compose', '-p', `mote-web-${item.slot}`, '-f', join(dirname(process.argv[1]), 'compose.yaml'),
    'up', '-d', ...(recreate ? ['--force-recreate'] : []), '--pull', 'never', '--wait', '--wait-timeout', '60', 'frontend'],
    { ...process.env, MOTE_WEB_IMAGE: item.image, MOTE_WEB_PORT: item.port });
  if (!await verified(item)) throw Error(`${item.slot} failed frontend verification`);
}
async function switchTo(state, candidate) {
  // Exercise the same forwarding path without exposing a client-selectable slot on the public listener.
  const preview = createServer((req, res) => proxy(req, res, candidate));
  preview.listen(0, host);
  await once(preview, 'listening');
  try {
    if (!await serving(preview.address().port, candidate.slot)) return false;
  } finally { preview.close(); }
  save(route, { active: candidate, previous: state.active });
  if (!await serving(port, candidate.slot)) {
    save(route, state);
    return false;
  }
  console.log(`Serving ${candidate.image} on ${candidate.slot}`);
  return true;
}
async function update(state) {
  if (!await serving(port, state.active.slot)) throw Error('Recover the current route before deploying');
  command('docker', ['pull', `${repo}:main`]);
  const image = command('docker', ['image', 'inspect', '--format', '{{range .RepoDigests}}{{println .}}{{end}}', `${repo}:main`])
    .split('\n').find(pinned);
  if (!image) throw Error('Missing pinned frontend digest');
  if (state.active.image === image) return;
  const slot = state.active.slot === 'blue' ? 'green' : 'blue';
  const candidate = { slot, port: ports[slot], origin, image };
  await start(candidate);
  if (!await switchTo(state, candidate)) throw Error('Proxy verification failed; previous route retained');
}

const recovery = join(dir, 'recovery.json');
// An independent probe can end an outage even while an update holds the mutation lock.
const cleared = join(dir, 'cleared.json');
function ended(history) {
  return history.outage && existsSync(cleared) && JSON.parse(readFileSync(cleared, 'utf8')) === history.outage;
}
async function mayRestartEngine() {
  if (process.env.MOTE_WEB_RECOVER_DOCKER !== '1' || process.env.DOCKER_CONTEXT ||
      process.env.DOCKER_HOST !== 'unix://' + join(runtime, 'pi-mote-docker.sock')) return false;
  const running = command('docker', ['ps', '--format', '{{.Names}}']);
  if (running && running.split('\n').some(name => !/^mote-web-(blue|green)-frontend-1$/.test(name))) return false;
  return !(await Promise.all([port, blue, green].map(p => serving(p)))).some(Boolean);
}
async function check(state) {
  const saved = existsSync(recovery) ? JSON.parse(readFileSync(recovery, 'utf8')) : null;
  const history = saved?.attempts && !ended(saved) ? saved : {
    outage: randomUUID(), attempts: 0, lastRestart: saved?.lastRestart ?? 0,
  };
  function recovered() {
    if (history.attempts) save(recovery, { attempts: 0, lastRestart: history.lastRestart });
  }
  if (await serving(port, state.active.slot)) return recovered();
  if (history.attempts >= 3) throw Error('Automatic recovery limit reached; inspect the frontend services');
  const previousDenial = history.denied;
  history.attempts++;
  history.denied = false;
  save(recovery, history);
  if (state.previous) {
    let ready = false;
    try { ready = await verified(state.previous); }
    catch (error) { console.error('Standby unavailable:', error.message); }
    if (!ready) {
      try { await start(state.previous); ready = true; }
      catch (error) { console.error('Cannot restore previous image:', error.message); }
    }
    if (ready && await switchTo(state, state.previous)) return recovered();
  }
  if (await serving(port, state.active.slot)) return recovered();
  if (await serving(state.active.port)) throw Error('Backend healthy; inspect the frontend proxy');
  try {
    await start(state.active, true);
  } catch (error) {
    history.denied = /unable to apply cgroup configuration: unable to start unit "docker-[a-f0-9]+\.scope"[^\n]*: Permission denied/.test(error.message);
    save(recovery, history);
    if (!history.denied || !previousDenial || history.restarted || Date.now() - history.lastRestart < 3600000 ||
        !await mayRestartEngine() || ended(history)) throw error;
    console.error('Repeated cgroup scope denial with no serving frontend; restarting dedicated Docker');
    history.restarted = true;
    history.lastRestart = Date.now();
    save(recovery, history);
    command('systemctl', ['--user', 'restart', 'pi-mote-docker.service']);
    if (!await serving(state.active.port)) await start(state.active);
  }
  if (!await serving(port, state.active.slot)) throw Error('Frontend did not recover');
  recovered();
}

async function main() {
  if (action === 'proxy') {
    load();
    createServer(proxy).listen(+port, host, () => console.log(`Listening on ${host}:${port}`));
    return;
  }
  if (action === 'probe') {
    if (!await serving(port, load().active.slot)) throw Error('Unhealthy frontend');
    if (existsSync(recovery)) {
      const history = JSON.parse(readFileSync(recovery, 'utf8'));
      if (history.attempts && !ended(history)) save(cleared, history.outage);
    }
    return;
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // The open file description keeps the lock until this process exits, including during recovery.
  const fd = openSync(join(runtime, 'mote-web-update.lock'), 'a', 0o600);
  const lock = spawnSync('flock', ['-n', '-E', '75', '3'], { stdio: ['ignore', 'ignore', 'inherit', fd] });
  if (lock.status !== 0) throw Error(lock.status === 75 ? 'Frontend update already in progress' : 'Cannot lock frontend');
  if (action === 'prepare') {
    const image = process.env.MOTE_WEB_IMAGE;
    if (existsSync(route) || !pinned(image)) throw Error('Initial preparation requires an empty route and pinned image');
    const active = { slot: 'blue', image, origin, port: blue };
    await start(active);
    save(route, { active });
  } else if (action === 'update') await update(load());
  else if (action === 'check') await check(load());
  else throw Error('Unknown frontend command');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
