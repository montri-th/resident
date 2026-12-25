#!/usr/bin/env node
/**
 * The published files against this checkout, byte for byte: node scripts/verify-live.mjs [--base <address>]
 * Reads every file the page needs (the root page files, assets, data, js) with the release's cache tag and compares SHA-256.
 */
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const args = process.argv.slice(2), opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const base = opt('--base', 'https://montri-th.github.io/resident/'), root = fileURLToPath(new URL('../', import.meta.url));
const walk = dir => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = [...['index.html', 'site.webmanifest', 'llms.txt', 'PRODUCT_STATEMENT.md', 'DATA_METHOD.md', 'design-intent.json', ...readdirSync(root).filter(f => f.endsWith('.css'))].map(f => join(root, f)), ...['assets', 'data', 'js'].flatMap(d => walk(join(root, d)))]
  .map(f => relative(root, f).split(sep).join('/'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex'), stamp = Date.now(), bad = [];
let next = 0;
async function worker() {
  while (next < files.length) {
    const f = files[next++];
    try {
      const r = await fetch(`${base}${f}?check=${stamp}`, {cache: 'no-store'});
      if (!r.ok) bad.push(`${f}: HTTP ${r.status}`);
      else if (sha(Buffer.from(await r.arrayBuffer())) !== sha(readFileSync(join(root, f)))) bad.push(`${f}: differs`);
    } catch (e) { bad.push(`${f}: ${e.message}`); }
  }
}
await Promise.all(Array.from({length: 8}, worker));
console.log(bad.length ? `${bad.length} of ${files.length} files differ\n${bad.slice(0, 20).join('\n')}` : `${files.length} files at ${base} equal this checkout`);
process.exit(bad.length ? 1 : 0);
