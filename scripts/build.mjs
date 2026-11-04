import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { extname } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { build } from 'vite';

await mkdir('.wasm-build', { recursive: true });
execFileSync(process.execPath, [
  'node_modules/assemblyscript/bin/asc.js', 'assembly/keypad.ts',
  '--outFile', '.wasm-build/keypad.wasm', '-Osize', '--runtime', 'stub', '--noExportMemory',
], { stdio: 'inherit' });
for (const [target, runtime] of [['browser', 'minimal'], ['worker', 'incremental']]) {
  execFileSync(process.execPath, [
    'node_modules/assemblyscript/bin/asc.js', 'assembly/' + target + '.ts',
    '--outFile', '.wasm-build/' + target + '.wasm', '--bindings', 'raw', '-Osize',
    '--runtime', runtime,
  ], { stdio: 'inherit' });
}

const clientDir = 'dist/client';
const help = await build({ configFile: false, build: {
  outDir: clientDir, emptyOutDir: true, assetsInlineLimit: 0,
  rolldownOptions: { input: 'src/help.js', preserveEntrySignatures: 'strict',
    output: { entryFileNames: 'assets/help-[hash].js' } },
} });
const helpEntry = help.output.find(chunk => chunk.type === 'chunk' && chunk.isEntry);
await build({ configFile: false, define: { HELP_MODULE_URL: JSON.stringify('/' + helpEntry.fileName) }, build: {
  outDir: '.wasm-build/entry', emptyOutDir: true, minify: true,
  lib: { entry: 'src/main.js', formats: ['es'], fileName: () => 'keypad.js', cssFileName: 'keypad' },
  rolldownOptions: { output: { minify: true } },
} });

// Serve the first screen in one response so its CSS and code compress together.
const entryPath = clientDir + '/index.html';
const [template, script, css] = await Promise.all([
  readFile('index.html', 'utf8'), readFile('.wasm-build/entry/keypad.js', 'utf8'),
  readFile('.wasm-build/entry/keypad.css', 'utf8'),
]);
const entry = template.replace(/\n\s*/g, '').replace('<!-- keypad script -->', () =>
  '<script type="module">' + script.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace('<!-- keypad styles -->', () => '<style>' + css + '</style>');
const compressed = brotliCompressSync(entry);
// The first React-free keypad was 2,946 bytes with gzip. Keep the new startup
// response within that transfer budget for browsers that accept Brotli.
if (compressed.length > 2946) throw new Error('Calculator startup exceeds the 2,946-byte Brotli budget');
await writeFile(entryPath, entry);

const text = (type) => type + '; charset=utf-8';
const files = {};
async function add(route, path, type) {
  files[route] = { body: await readFile(path, 'utf8'), type: text(type) };
}
await add('/', clientDir + '/index.html', 'text/html');
files['/'].encodings = {
  br: compressed.toString('base64'),
  gzip: gzipSync(entry).toString('base64'),
};
await add('/help.md', 'public/help.md', 'text/markdown');
await add('/source/index.html', 'index.html', 'text/plain');
for (const file of ['main.js', 'style.css', 'keypad-text.js']) {
  await add('/source/' + file, 'src/' + file, 'text/plain');
}
await add('/source/app.ts', 'assembly/app.ts', 'text/plain');
await add('/source/keypad.ts', 'assembly/keypad.ts', 'text/plain');
const types = { '.css': 'text/css', '.js': 'text/javascript' };
for (const file of await readdir(clientDir + '/assets')) {
  if (extname(file) === '.wasm') {
    files['/assets/' + file] = {
      body: (await readFile(clientDir + '/assets/' + file)).toString('base64'),
      type: 'application/wasm',
      base64: true,
    };
    continue;
  }
  const type = types[extname(file)];
  if (!type) throw new Error('Unknown calculator asset type: ' + file);
  await add('/assets/' + file, clientDir + '/assets/' + file, type);
}

await build({
  configFile: false,
  plugins: [{
    name: 'embed-calculator-files',
    resolveId(id) {
      if (id === 'virtual:calculator-files' || id === 'virtual:calculator-module') return '\0' + id;
    },
    load(id) {
      if (id === '\0virtual:calculator-module') return 'export { default } from "calculator:wasm"';
      if (id === '\0virtual:calculator-files') return 'export default ' + JSON.stringify(files);
    },
  }],
  build: {
    ssr: 'worker/index.js',
    outDir: 'dist/server',
    emptyOutDir: true,
    rollupOptions: { external: ['calculator:wasm'],
      output: { entryFileNames: 'index.js', paths: { 'calculator:wasm': './app.wasm' } } },
  },
});

await mkdir('dist/.openai', { recursive: true });
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
await copyFile('.wasm-build/worker.wasm', 'dist/server/app.wasm');
