import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { registerHooks } from 'node:module';

// On Sites this import is a precompiled WebAssembly module. Match that
// contract in Node without adding Node-specific code to the hosted worker.
const moduleUrl = new URL('../dist/server/app.wasm', import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    if (url !== moduleUrl) return nextLoad(url, context);
    return {
      format: 'module',
      source: 'import { readFileSync } from "node:fs"; export default new WebAssembly.Module(readFileSync(new URL(import.meta.url)));',
      shortCircuit: true,
    };
  },
});
const { default: worker } = await import('../dist/server/index.js');

const port = Number(process.env.PORT ?? 4387);
createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method;
    const body = method !== 'GET' && method !== 'HEAD' ? Readable.toWeb(incoming) : undefined;
    const response = await worker.fetch(new Request('http://127.0.0.1:' + port + incoming.url, {
      method, headers: incoming.headers, body, duplex: body ? 'half' : undefined,
    }), { OPENAI_API_KEY: process.env.OPENAI_API_KEY, CALCULATOR_LOCAL_PREVIEW: '1' });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch {
    outgoing.writeHead(500).end('Preview request failed');
  }
}).listen(port, '127.0.0.1', () => console.log('Calculator preview at http://127.0.0.1:' + port));
