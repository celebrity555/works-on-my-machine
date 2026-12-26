import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

const windows = process.platform === 'win32';

function invocation([bin, ...args]) {
  if (bin === 'node') return [process.execPath, args];
  // Avoid a command shell even when npm is installed as npm.cmd.
  if (bin === 'npm' && windows) {
    const npm = [process.env.npm_execpath, join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')]
      .find(p => p && /npm-cli\.js$/i.test(p) && existsSync(p));
    if (!npm) throw new Error('Cannot locate npm-cli.js. Run a Node script directly with -- node script.js');
    return [process.execPath, [npm, ...args]];
  }
  return [bin, args];
}

function launch(bin, args, cwd, options) {
  if (!windows) return spawn(bin, args, { ...options, cwd });
  // Some Windows runtimes report ENOENT with an explicit Unicode cwd.
  // Inherit it instead. Keep the change synchronous and restore it even
  // when spawn throws. This CLI runs one command at a time.
  const original = process.cwd();
  try {
    process.chdir(cwd);
    return spawn(bin, args, options);
  } finally {
    process.chdir(original);
  }
}

function terminate(child) {
  if (!child.pid) return;
  if (windows) {
    spawnSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, timeout: 3000 });
  } else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already exited */ }
  }
  child.kill('SIGKILL');
}

export function run(command, cwd, timeout, signal) {
  signal?.throwIfAborted();
  const [bin, args] = invocation(command);
  return new Promise((resolve, reject) => {
    const child = launch(bin, args, cwd, {
      shell: false, windowsHide: true, detached: !windows,
      env: { ...process.env, PWD: cwd, INIT_CWD: cwd, WOMM_RUNNING: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '', timedOut = false;
    child.stdout.setEncoding('utf8').on('data', s => { stdout = (stdout + s).slice(-16384); });
    child.stderr.setEncoding('utf8').on('data', s => { stderr = (stderr + s).slice(-16384); });
    const stop = () => terminate(child);
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeout);
    child.once('error', reject);
    child.once('close', (code, killedBy) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      if (signal?.aborted) return reject(signal.reason);
      const log = stripVTControlCharacters(stderr + '\n' + stdout).replaceAll(cwd, '<project>');
      const lines = log.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const line = lines.find(s => /error|fail|exception/i.test(s)) ?? lines[0] ?? '';
      const key = log.match(/\b(?:ERR_[A-Z0-9_]+|ENOENT|ENOTDIR|EACCES|EPERM|EINVAL)\b/)?.[0]
        ?? line.slice(0, 160);
      const status = timedOut ? 'timeout' : code === 0 ? 'pass' : 'fail';
      const signature = status === 'fail' ? [killedBy || code, key].join(':') : status;
      resolve({ status, code, signature, ...(status === 'pass' ? {} : { detail: line.slice(0, 300) }) });
    });
  });
}
