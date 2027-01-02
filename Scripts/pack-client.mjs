// Turns the one-file clients into small pages plus fingerprinted files.
//
// index.html and mobile.html stay the files to edit. At deploy time their styles and scripts move to
// /assets/app/<name>-<hash>, minified. A file's name changes only when its content does, so browsers keep
// it for good and a visit after a small change downloads only what changed.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const KEEP_INLINE = 4096; // Small early scripts are quicker inside the page than as a request.

async function findTerser(root) {
  for (const base of [path.join(root, 'shared-mobile/package.json'), path.join(root, 'package.json')]) {
    try { return createRequire(base)('terser'); } catch { /* try the next place */ }
  }
  return null;
}

// Splits a page into plain HTML, styles and scripts without touching anything that only looks like a tag.
function tokenize(html) {
  const tokens = [], tag = /<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi;
  let from = 0, match;
  while ((match = tag.exec(html))) {
    if (!match[1]) continue;
    tokens.push({ kind: 'html', text: html.slice(from, match.index) });
    tokens.push({ kind: match[1].toLowerCase(), attrs: match[2], body: match[3], text: match[0] });
    from = match.index + match[0].length;
  }
  tokens.push({ kind: 'html', text: html.slice(from) });
  return tokens;
}

// Removes comments and spare whitespace, leaving quoted text and url() alone.
export function minifyCss(css) {
  return css.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\((?!["'])[^)]*\))|\/\*[\s\S]*?\*\/|\s+/g, (all, keep) => keep || (all.startsWith('/*') ? '' : ' '))
    .replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\((?!["'])[^)]*\))|\s*([{};])\s*/g, (all, keep, mark) => keep || mark).replace(/;}/g, '}').trim();
}

const hasOnlyFiller = text => !text.replace(/<!--[\s\S]*?-->/g, '').trim();
const quotedUrl = /url\(\s*["']?(?!data:|https?:|\/|#|blob:|%23)([^"')]+)/i;

export async function packClient({ root, destination, page }) {
  const terser = await findTerser(root);
  if (!terser) console.warn(`[pack] terser is not installed; ${page} is split but not minified.`);
  const out = path.join(destination, 'assets/app'), files = [], made = new Map();
  await mkdir(out, { recursive: true });

  const minifyJs = async code => {
    if (!terser) return code;
    const result = await terser.minify(code, { ecma: 2022, compress: { toplevel: false, drop_debugger: false }, mangle: { toplevel: false }, format: { comments: false } });
    return result.code;
  };
  const emit = async (name, type, content) => {
    const file = `${name}-${createHash('sha256').update(content).digest('hex').slice(0, 12)}.${type}`;
    if (!made.has(file)) { made.set(file, true); files.push({ file, size: content.length }); await writeFile(path.join(out, file), content); }
    return `/assets/app/${file}`;
  };
  // A script that only runs code and declares nothing can share a file with its neighbours.
  const standsAlone = async code => {
    if (!terser) return false;
    const { ast } = await terser.minify(code, { compress: false, mangle: false, parse: {}, format: { ast: true, code: false } });
    return ast.body.every(node => node.TYPE === 'SimpleStatement' || node.TYPE === 'EmptyStatement');
  };

  const base = page.replace(/\.html$/, ''), html = await readFile(path.join(root, page), 'utf8');
  const tokens = tokenize(html), result = [], preload = [];
  let inBody = false, index = 0;
  const isClassic = token => token.kind === 'script' && !token.attrs.trim();
  const isPlainStyle = token => token.kind === 'style' && !/\bmedia\s*=/i.test(token.attrs);

  // Files that were already separate get the same treatment.
  const external = async text => {
    for (const [all, before, url, after] of [...text.matchAll(/(<(?:script|link)\b[^>]*?(?:src|href)=")(\/[\w./-]+\.(?:js|css))(?:\?[^"]*)?("[^>]*>)/gi)]) {
      let code;
      try { code = await readFile(path.join(destination, url.slice(1)), 'utf8'); } catch { continue; }
      if (url.endsWith('.css') && quotedUrl.test(code)) continue;
      const type = url.endsWith('.css') ? 'css' : 'js';
      const target = await emit(path.basename(url).replace(/\.\w+$/, ''), type, type === 'css' ? minifyCss(code) : await minifyJs(code));
      text = text.replace(all, before + target + after);
    }
    return text;
  };

  while (index < tokens.length) {
    const token = tokens[index];
    if (token.kind === 'html') {
      if (/<body\b/i.test(token.text)) inBody = true;
      result.push(await external(token.text)); index++; continue;
    }
    if (token.kind === 'script' && /\bdata-orbyte-inline-bundle\b/.test(token.attrs)) {
      const name = token.attrs.match(/\bid="([^"]+)"/)[1];
      result.push(`<script${token.attrs} data-src="${await emit(name.replace('orbyte-inline-', ''), 'js', await minifyJs(token.body))}"></script>`);
      index++; continue;
    }
    if (!isClassic(token) && !isPlainStyle(token)) { result.push(token.kind === 'script' ? await external(token.text) : token.text); index++; continue; }

    // Collect neighbours with nothing but whitespace between them.
    const run = [];
    while (index < tokens.length) {
      const next = tokens[index];
      if (next.kind === 'html') {
        const following = tokens[index + 1];
        if (!hasOnlyFiller(next.text) || !following || !(isClassic(following) || isPlainStyle(following))) break;
        // In the head, scripts may add styles of their own, so the order there stays exactly as written.
        if (!inBody && following.kind !== run[run.length - 1].kind) break;
        index++; continue;
      }
      if (!isClassic(next) && !isPlainStyle(next)) break;
      if (!inBody && run.length && next.kind !== run[0].kind) break;
      run.push(next); index++;
    }
    const styles = run.filter(item => item.kind === 'style'), scripts = run.filter(item => item.kind === 'script');
    const css = styles.map(item => item.body).join('\n');
    if (styles.length) {
      if (quotedUrl.test(css)) throw new Error(`[pack] ${page} has a relative url() in a style: ${css.match(quotedUrl)[0]}`);
      if (css.length < KEEP_INLINE) result.push(`<style>${minifyCss(css)}</style>`);
      else result.push(`<link rel="stylesheet" href="${await emit(base, 'css', minifyCss(css))}">`);
    }
    let group = [];
    const flush = async () => {
      if (!group.length) return;
      // Each part keeps its own try, so one failing part cannot stop the next, just like separate scripts.
      const code = group.length === 1 ? group[0] : group.map(part => `try{${part}\n}catch(e){reportError(e)}`).join('\n');
      group = [];
      const small = await minifyJs(code);
      if (small.length < KEEP_INLINE && !/<\/script/i.test(small)) { result.push(`<script>${small}</script>`); return; }
      const url = await emit(base, 'js', small);
      preload.push(url); result.push(`<script src="${url}"></script>`);
    };
    for (const script of scripts) {
      if (!script.body.trim()) continue;
      if (inBody && await standsAlone(script.body)) group.push(script.body);
      else { await flush(); group.push(script.body); await flush(); }
    }
    await flush();
  }
  let packed = result.join('').replace(/\n\s*\n+/g, '\n');
  packed = packed.replace(/(<meta charset="utf-8">)/i, `$1\n${preload.map(url => `<link rel="preload" as="script" href="${url}">`).join('\n')}`);
  await writeFile(path.join(destination, page), packed);
  console.log(`[pack] ${page}: ${(html.length / 1024).toFixed(0)} KB page -> ${(packed.length / 1024).toFixed(0)} KB page + ${files.length} cached files, ${(files.reduce((sum, f) => sum + f.size, 0) / 1024).toFixed(0)} KB`);
}
