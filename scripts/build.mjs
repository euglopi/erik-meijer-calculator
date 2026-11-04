import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { extname } from 'node:path';
import { build } from 'vite';

await mkdir('.wasm-build', { recursive: true });
for (const [target, runtime] of [['browser', 'minimal'], ['worker', 'incremental']]) {
  execFileSync(process.execPath, [
    'node_modules/assemblyscript/bin/asc.js', 'assembly/' + target + '.ts',
    '--outFile', '.wasm-build/' + target + '.wasm', '--bindings', 'raw', '-Osize',
    '--runtime', runtime,
  ], { stdio: 'inherit' });
}

const clientDir = 'dist/client';
await build({ configFile: false, build: { outDir: clientDir, emptyOutDir: true, assetsInlineLimit: 0 } });

const text = (type) => type + '; charset=utf-8';
const files = {};
async function add(route, path, type) {
  files[route] = { body: await readFile(path, 'utf8'), type: text(type) };
}
await add('/', clientDir + '/index.html', 'text/html');
await add('/help.md', 'public/help.md', 'text/markdown');
await add('/source/index.html', 'index.html', 'text/plain');
for (const file of ['main.js', 'style.css']) {
  await add('/source/' + file, 'src/' + file, 'text/plain');
}
await add('/source/app.ts', 'assembly/app.ts', 'text/plain');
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
