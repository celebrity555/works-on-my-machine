import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.cwd();
// An easy mistake in a plugin loader: "#" starts a fragment in a file URL.
const url = process.argv.includes('--fixed')
  ? pathToFileURL(join(dir, 'plugin.mjs')).href
  : 'file://' + (dir.startsWith('/') ? '' : '/') + dir.replaceAll('\\', '/') + '/plugin.mjs';
const plugin = await import(url);
if (plugin.default !== 42) throw new Error('Unexpected plugin result');
