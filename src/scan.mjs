import { cpSync, lstatSync, mkdtempSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { run } from './runner.mjs';
import { cases, reduce, valid } from './cases.mjs';

const excluded = new Set(['.git', '.svn', '.hg', '.npmrc', '.netrc', '.ssh', '.aws', '.codex']);

function inside(parent, target) {
  const path = relative(parent, target);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

function snapshot(project, destination) {
  cpSync(project, destination, {
    recursive: true, verbatimSymlinks: true,
    filter(path) {
      const name = basename(path);
      if (path !== project && (excluded.has(name) || name === '.env' || name.startsWith('.env.'))) return false;
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) {
        const link = readlinkSync(path);
        if (isAbsolute(link) || !inside(project, resolve(dirname(path), link))) {
          throw new Error('Unsupported absolute or external symlink: ' + relative(project, path));
        }
      } else if (!stat.isDirectory() && !stat.isFile()) {
        throw new Error('Unsupported file type: ' + relative(project, path));
      }
      return true;
    },
  });
}

export async function scan({
  project, command, suffixes = cases, timeout = 30000, shrink = true, signal, progress = () => {},
}) {
  if (!suffixes.length || !suffixes.every(valid)) throw new Error('Invalid or empty path suffix');
  const source = realpathSync(project);
  if (!lstatSync(source).isDirectory()) throw new Error('Expected a project directory');
  const temp = realpathSync(tmpdir());
  if (inside(source, temp)) throw new Error('Choose a project below the temp root or set a different OS temp directory');
  const root = mkdtempSync(join(temp, 'womm-'));
  const seed = join(root, 'snapshot');
  const report = { platform: process.platform, node: process.version, runs: 0, rows: [], result: 'pass' };
  async function trial(suffix) {
    signal?.throwIfAborted();
    const cwd = join(root, 'project' + suffix);
    try {
      // Keep recursive copy destinations ASCII under the temp root. Rename
      // only the completed copy, then verify the actual directory entry.
      const stage = join(root, 'stage');
      cpSync(seed, stage, { recursive: true, verbatimSymlinks: true });
      renameSync(stage, cwd);
      const expected = basename(cwd).normalize('NFC');
      if (!readdirSync(root).some(name => name.normalize('NFC') === expected)) {
        throw new Error('Could not create test directory ' + expected);
      }
      report.runs++;
      return await run(command, cwd, timeout, signal);
    } finally {
      rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  const probeTimeout = new Error('Probe timed out');
  try {
    snapshot(source, seed);
    for (const suffix of ['', ...new Set(suffixes)]) {
      const row = { suffix, ...await trial(suffix) };
      report.rows.push(row);
      progress(row);
      if (row.status === 'pass') continue;
      if (!suffix || row.status === 'timeout') {
        report.result = suffix ? 'timeout' : 'baseline-failed';
        break;
      }
      report.result = 'failure';
      const matches = async s => {
        const candidate = await trial(s);
        if (candidate.status === 'timeout') throw probeTimeout;
        return candidate.signature === row.signature;
      };
      if (!(await matches(suffix))) {
        row.unstable = true;
        continue;
      }
      if (shrink) {
        const reduction = await reduce(suffix, matches);
        if (await matches(reduction.suffix)) row.reduction = reduction;
        else row.unstable = true;
      }
    }
    // A second control helps catch commands that started failing everywhere.
    if (report.result === 'failure') {
      report.control = await trial('');
      if (report.control.status !== 'pass' || report.rows.some(r => r.unstable)) report.result = 'unstable';
    }
    return report;
  } catch (error) {
    if (error !== probeTimeout) throw error;
    report.result = 'timeout';
    return report;
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
}
