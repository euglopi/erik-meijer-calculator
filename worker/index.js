import files from 'virtual:calculator-files';
import { handleChat } from './chat.js';
import { readJson } from './read-json.js';
import { keypadText } from '../src/keypad-text.js';
import { instantiate } from '../.wasm-build/worker.js';
import module from 'virtual:calculator-module';

const keypad = keypadText();
const wasm = await instantiate(module, { host: keypad.host });

const version = '2026-07-28';
const keys = wasm.keypadLabels();
const sourceFiles = ['index.html', 'app.ts', 'keypad.ts', 'keypad-text.js', 'main.js', 'style.css', 'calculate.js'];
const objectSchema = (properties = {}, required = []) => ({
  type: 'object', properties, required, additionalProperties: false,
});
const tools = [
  {
    name: 'calculator_help',
    description: 'Get calculator help, keyboard shortcuts, and links to the calculator source.',
    inputSchema: objectSchema(),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'calculator_source',
    description: 'Read one public calculator source file to answer questions about its behavior.',
    inputSchema: objectSchema({ file: { type: 'string', enum: sourceFiles } }, ['file']),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'calculator_run',
    description: 'Run a sequence of calculator keypad presses from zero. Does not change the open page.',
    inputSchema: objectSchema({
      keys: { type: 'array', items: { type: 'string', enum: keys }, minItems: 1, maxItems: 128 },
    }, ['keys']),
    annotations: { readOnlyHint: true },
  },
];

function toolResult(text, isError = false) {
  return { content: [{ type: 'text', text }], ...(isError ? { isError } : {}) };
}

function contentEncoding(request, entry) {
  if (!entry.encodings) return undefined;
  const accepted = (request.headers.get('Accept-Encoding') ?? '').split(',').map(item => {
    const [name, quality] = item.trim().toLowerCase().split(/\s*;\s*q=/);
    return [name, quality === undefined ? 1 : Number(quality)];
  });
  const quality = name => accepted.find(([key]) => key === name)?.[1] ??
    accepted.find(([key]) => key === '*')?.[1] ?? 0;
  const br = quality('br'), gzip = quality('gzip');
  return br >= gzip && br > 0 ? 'br' : gzip > 0 ? 'gzip' : undefined;
}

function callTool({ name, arguments: args = {} } = {}) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return toolResult('Arguments must be an object.', true);
  }
  const keys = Array.isArray(args.keys) && args.keys.length <= 128 &&
    args.keys.every((key) => typeof key === 'string' && key.length <= 2) ? args.keys : [];
  const [kind, value] = wasm.executeTool(
    typeof name === 'string' ? name : '',
    typeof args.file === 'string' ? args.file : '',
    keys,
    Object.keys(args).length,
  );
  if (kind === 'file') return toolResult(files[value].body);
  if (kind === 'keys') {
    // Reset the shared instance and run the entire sequence synchronously.
    wasm.press('AC'.charCodeAt(0));
    for (const key of keys) wasm.press(key.charCodeAt(0));
    const [display, equation, style] = keypad.display();
    return toolResult(JSON.stringify({ display, equation, pending: wasm.isPending() }), style === 'error');
  }
  return toolResult(value, true);
}

async function handleMcp(request) {
  const error = (id, code, message) => Response.json({ jsonrpc: '2.0', id, error: { code, message } });
  let message;
  try {
    message = await readJson(request, 8192);
  } catch (failure) {
    if (failure instanceof RangeError) return error(null, -32600, 'Request is too large.');
    return error(null, -32700, 'Invalid JSON.');
  }
  if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string' ||
      ![null, 'string', 'number', 'undefined'].includes(message.id === null ? null : typeof message.id)) {
    return error(null, -32600, 'Invalid JSON-RPC request.');
  }
  if (message.id === undefined) return new Response(null, { status: 202 });
  const { id, method, params } = message;
  let result;
  switch (method) {
    case 'server/discover':
      result = { supportedVersions: [version], capabilities: { tools: {} } };
      break;
    case 'tools/list':
      result = { tools };
      break;
    case 'tools/call':
      result = callTool(params ?? {});
      break;
    default:
      return error(id, -32601, 'Method not found.');
  }
  return Response.json({ jsonrpc: '2.0', id, result });
}

export default {
  async fetch(request, env = {}) {
    const { pathname } = new URL(request.url);
    if (pathname === '/chat') return handleChat(request, env, wasm, tools, callTool);
    if (pathname === '/mcp') {
      if (request.method === 'POST') return handleMcp(request);
      return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    if (pathname === '/source/calculate.js') {
      return new Response(null, { status: 308, headers: { Location: '/source/keypad.ts' } });
    }
    const entry = Object.hasOwn(files, pathname) ? files[pathname] : undefined;
    if (!entry) return new Response('Not found', { status: 404 });
    const encoding = contentEncoding(request, entry);
    const binary = encoding ? entry.encodings[encoding] : entry.base64 ? entry.body : null;
    const body = binary ? Uint8Array.from(atob(binary), char => char.charCodeAt(0)) : entry.body;
    return new Response(request.method === 'HEAD' ? null : body, {
      encodeBody: 'manual',
      headers: {
        'Content-Type': entry.type,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store',
        ...(entry.encodings && { Vary: 'Accept-Encoding' }),
        ...(encoding && { 'Content-Encoding': encoding }),
      },
    });
  },
};
