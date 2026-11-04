import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { build } from 'vite';

const clientDir = 'dist/client';
await build({ configFile: false, build: { outDir: clientDir, emptyOutDir: true } });

const text = (type) => type + '; charset=utf-8';
const files = {};
async function add(route, path, type) {
  files[route] = { body: await readFile(path, 'utf8'), type: text(type) };
}
await add('/', clientDir + '/index.html', 'text/html');
await add('/help.md', 'public/help.md', 'text/markdown');
await add('/source/index.html', 'index.html', 'text/plain');
for (const file of ['calculate.js', 'main.js', 'style.css']) {
  await add('/source/' + file, 'src/' + file, 'text/plain');
}
const types = { '.css': 'text/css', '.js': 'text/javascript' };
for (const file of await readdir(clientDir + '/assets')) {
  const type = types[extname(file)];
  if (!type) throw new Error('Unknown calculator asset type: ' + file);
  await add('/assets/' + file, clientDir + '/assets/' + file, type);
}

await build({
  configFile: false,
  plugins: [{
    name: 'embed-calculator-files',
    resolveId(id) {
      if (id === 'virtual:calculator-files') return '\0' + id;
    },
    load(id) {
      if (id === '\0virtual:calculator-files') return 'export default ' + JSON.stringify(files);
    },
  }],
  build: {
    ssr: 'worker/index.js',
    outDir: 'dist/server',
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'index.js' } },
  },
});

await mkdir('dist/.openai', { recursive: true });
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
