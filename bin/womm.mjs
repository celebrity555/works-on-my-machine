#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { scan } from '../src/scan.mjs';

const help = `Works On My Machine  0.1.0
  womm demo [--fixed]                Run the plugin example
  womm test [options] -- node app.js Run a trusted command in project copies

  --project DIR     Source directory (default: current directory)
  --case SUFFIX     Replace defaults. Repeat to add more suffixes
  --timeout MS      Per invocation, default 30000
  --no-shrink       Skip character-by-character reduction
  --json            Print machine-readable results
  --help            Show usage

With no command, test runs npm test. Use relative script paths.
Commands inherit your environment and permissions. This is not a sandbox.
Exit 0 = pass, 1 = reproduced failure, 2 = inconclusive or setup error.`;

async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args[0] === '--help' || args[0] === '-h') { console.log(help); return; }
  if (process.env.WOMM_RUNNING) throw new Error('Nested womm run. Pick a different test command.');
  const mode = args.shift();
  if (!['demo', 'test'].includes(mode)) throw new Error('Expected demo or test. See --help.');
  const split = args.indexOf('--');
  const command = split === -1 ? ['npm', 'test'] : args.splice(split).slice(1);
  const { values: opts } = parseArgs({ args, options: {
    project: { type: 'string' }, case: { type: 'string', multiple: true },
    timeout: { type: 'string', default: '30000' },
    'no-shrink': { type: 'boolean' }, fixed: { type: 'boolean' },
    json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (opts.help) { console.log(help); return; }
  const timeout = Number(opts.timeout);
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2147483647) throw new Error('Invalid timeout');
  if (!command[0]) throw new Error('Missing command after --');
  const demo = mode === 'demo';
  if (demo && (opts.project !== undefined || split !== -1)) throw new Error('Use test for a custom command or project');
  if (!demo && opts.fixed) throw new Error('--fixed requires demo');
  const project = demo ? fileURLToPath(new URL('../fixtures/plugin-loader/', import.meta.url)) : opts.project ?? '.';
  const signal = new AbortController();
  const abort = () => signal.abort(new Error('Interrupted'));
  process.once('SIGINT', abort);
  process.once('SIGTERM', abort);
  if (!opts.json) console.log('Works On My Machine  /  ' + process.platform + '  /  ' + process.version);
  const report = await scan({
    project, timeout, signal: signal.signal, suffixes: opts.case, shrink: !opts['no-shrink'],
    command: demo ? ['node', 'main.mjs', ...(opts.fixed ? ['--fixed'] : [])] : command,
    progress(row) {
      if (opts.json) return;
      console.log('  ' + row.status.toUpperCase().padEnd(8) + 'project' + row.suffix +
        (row.suffix ? '' : '  (control)') + (row.detail ? '   ' + row.detail : ''));
    },
  });
  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('\n' + report.result.toUpperCase() + '  ·  ' + report.rows.length + ' cases  ·  ' + report.runs + ' runs');
    if (report.result === 'baseline-failed') console.log('Control failed. Check the command, dependencies, and timeout first.');
    if (report.result === 'timeout') console.log('A command timed out. Increase --timeout before drawing conclusions.');
    if (report.result === 'unstable') console.log('Inconsistent repeats. No reliable trigger established.');
    if (report.result === 'failure') {
      for (const row of report.rows.filter(r => r.reduction)) {
        const r = row.reduction;
        console.log('  ' + JSON.stringify(row.suffix) + ' -> ' + JSON.stringify(r.suffix) +
          (r.complete ? '' : ' (probe limit)') + '   ' + row.signature);
      }
    }
  }
  process.exitCode = report.result === 'pass' ? 0 : report.result === 'failure' ? 1 : 2;
}
main().catch(error => {
  console.error('womm: ' + error.message);
  process.exitCode = 2;
});
