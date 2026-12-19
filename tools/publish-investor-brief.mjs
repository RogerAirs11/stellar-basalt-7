#!/usr/bin/env node
/** Package the reviewed standalone brief for the existing, strict static CSP.
 * The source in docs/ stays self-contained and byte-for-byte unchanged. This
 * runs after HTML minification so the hashed assets cannot be rewritten. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const source = new URL('../docs/investors/Investor-Brief-2026-12.html', import.meta.url);
const client = new URL('../dist/client/', import.meta.url);
const sha256 = (value, encoding) => createHash('sha256').update(value).digest(encoding);

export function hostedInvestorAssets(html) {
  const take = tag => {
    const matches = [...html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'gi'))];
    if (matches.length !== 1 || (html.match(new RegExp(`<${tag}\\b`, 'gi')) ?? []).length !== 1) {
      throw new Error(`Investor brief must have exactly one reviewed inline ${tag} block`);
    }
    return matches[0];
  };
  const style = take('style'), script = take('script');
  const files = new Map();
  const put = (stem, extension, content) => {
    const name = `${stem}-${sha256(content, 'hex').slice(0, 20)}.${extension}`;
    files.set(`assets/${name}`, content);
    return name;
  };
  // A data-URL image is already permitted by the static CSP, but data-URL
  // fonts are not. Reuse the exact bundled WOFF2 bytes as same-origin assets.
  const css = style[1].replace(/url\(\s*(['"]?)data:font\/woff2;base64,([A-Za-z0-9+/]+={0,2})\1\s*\)/g, (_all, _quote, data) => {
    const font = Buffer.from(data, 'base64');
    if (font.subarray(0, 4).toString('ascii') !== 'wOF2') throw new Error('Invalid embedded WOFF2 font');
    return `url("./${put('brief-font', 'woff2', font)}")`;
  });
  if (/data:font\//i.test(css)) throw new Error('Unpack all embedded fonts for the static CSP');
  const stylesheet = put('brief', 'css', css);
  const javascript = put('brief', 'js', script[1]);
  const index = html
    .replace(style[0], () => `<link rel="stylesheet" href="./assets/${stylesheet}" integrity="sha256-${sha256(css, 'base64')}">`)
    .replace(script[0], () => `<script src="./assets/${javascript}" integrity="sha256-${sha256(script[1], 'base64')}"></script>`);
  files.set('index.html', index);
  return files;
}

export async function publishInvestorBrief(output = new URL('investors/2026-12/', client)) {
  const files = hostedInvestorAssets(await readFile(source, 'utf8'));
  await mkdir(new URL('assets/', output), { recursive: true });
  for (const [name, contents] of files) await writeFile(new URL(name, output), contents);
  return files.size;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!(await stat(new URL('index.html', client))).isFile()) throw new Error('Build dist/client first');
  const count = await publishInvestorBrief();
  console.log(`Investor brief: ${count} files at /investors/2026-12/ (existing CSP unchanged)`);
}
