// Build: esbuild bundle -> dist/, generate index.html + versioned service worker.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

// Allow building with globally provided node_modules (offline environments).
const nodePaths = [path.join(root, 'node_modules'), ...(process.env.NODE_PATH ? process.env.NODE_PATH.split(path.delimiter) : [])];

const result = await build({
  entryPoints: [path.join(root, 'src/main.tsx')],
  bundle: true,
  splitting: true,
  format: 'esm',
  outdir: path.join(dist, 'assets'),
  entryNames: '[name]-[hash]',
  chunkNames: 'chunk-[hash]',
  assetNames: '[name]-[hash]',
  minify: !process.env.DEBUG,
  sourcemap: false,
  target: ['chrome90', 'safari15', 'firefox90'],
  jsx: 'automatic',
  loader: { '.ttf': 'file', '.png': 'file' },
  define: { 'process.env.NODE_ENV': '"production"', __APP_VERSION__: JSON.stringify(pkg.version) },
  nodePaths,
  metafile: true,
  logLevel: 'warning',
});

const outputs = Object.keys(result.metafile.outputs).map((p) => path.relative(dist, path.resolve(root, p)).split(path.sep).join('/'));
const entry = outputs.find((o) => /assets\/main-.*\.js$/.test(o));
const css = outputs.find((o) => /assets\/main-.*\.css$/.test(o));

// Stable worker entry URL, precached together with the application.
await build({ entryPoints: [path.join(root,'src/core/pattern.worker.ts')], bundle:true, format:'esm', outfile:path.join(dist,'pattern-worker.js'), target:['chrome90','safari15','firefox90'], minify:!process.env.DEBUG });

// copy public
const copy = (src, dst) => {
  for (const f of fs.readdirSync(src)) {
    const s = path.join(src, f), d = path.join(dst, f);
    if (fs.statSync(s).isDirectory()) { fs.mkdirSync(d, { recursive: true }); copy(s, d); } else fs.copyFileSync(s, d);
  }
};
copy(path.join(root, 'public'), dist);

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace('<!--CSS-->', css ? `<link rel="stylesheet" href="./${css}">` : '')
  .replace('<!--JS-->', `<script type="module" src="./${entry}"></script>`);
fs.writeFileSync(path.join(dist, 'index.html'), html);

// service worker with precache manifest
const all = [];
const walk = (d) => fs.readdirSync(d).forEach((f) => { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : all.push(path.relative(dist, p).split(path.sep).join('/')); });
walk(dist);
const files = all.filter((f) => f !== 'sw.js');
const hash = crypto.createHash('sha256');
for (const f of files.sort()) hash.update(f).update(fs.readFileSync(path.join(dist, f)));
const version = `${pkg.version}-${hash.digest('hex').slice(0, 10)}`;
const sw = fs.readFileSync(path.join(root, 'src/sw.template.js'), 'utf8')
  .replace('__VERSION__', version)
  .replace('__PRECACHE__', JSON.stringify(['./', ...files.map((f) => './' + f)], null, 1));
fs.writeFileSync(path.join(dist, 'sw.js'), sw);
console.log(`Built Knotly ${version}: ${files.length} files`);
