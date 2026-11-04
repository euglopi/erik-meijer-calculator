import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import worker from '../dist/server/index.js';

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
