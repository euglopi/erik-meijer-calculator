import files from 'virtual:calculator-files';
import { calculate, initial } from '../src/calculate.js';

const version = '2026-07-28';
const keys = [...'0123456789.+−×÷±%=⌫', 'AC'];
const sourceFiles = ['index.html', 'calculate.js', 'main.js', 'style.css'];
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

function callTool({ name, arguments: args = {} } = {}) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return toolResult('Arguments must be an object.', true);
  }
  if (name === 'calculator_help' && Object.keys(args).length === 0) {
    return toolResult(files['/help.md'].body);
  }
  if (name === 'calculator_source' && Object.keys(args).length === 1 && sourceFiles.includes(args.file)) {
    return toolResult(files['/source/' + args.file].body);
  }
  if (name === 'calculator_run' && Object.keys(args).length === 1) {
    if (!Array.isArray(args.keys) || args.keys.length < 1 || args.keys.length > 128 ||
        !args.keys.every((key) => keys.includes(key))) {
      return toolResult('Pass 1 to 128 valid keypad labels in keys.', true);
    }
    const state = args.keys.reduce(calculate, initial);
    return toolResult(JSON.stringify({
      display: state.error || state.value.replace(/^-/, '−'),
      equation: state.equation,
      pending: state.operator !== null,
    }), Boolean(state.error));
  }
  return toolResult('Unknown tool or invalid arguments.', true);
}

async function handleMcp(request) {
  const error = (id, code, message) => Response.json({ jsonrpc: '2.0', id, error: { code, message } });
  let message;
  try {
    // Bound input even when a client omits Content-Length.
    const reader = request.body?.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let body = '';
    if (reader) {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 8192) {
          await reader.cancel();
          return error(null, -32600, 'Request is too large.');
        }
        body += decoder.decode(value, { stream: true });
      }
    }
    message = JSON.parse(body + decoder.decode());
  } catch {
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
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/mcp') {
      if (request.method === 'POST') return handleMcp(request);
      return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const entry = Object.hasOwn(files, pathname) ? files[pathname] : undefined;
    if (!entry) return new Response('Not found', { status: 404 });
    return new Response(request.method === 'HEAD' ? null : entry.body, {
      headers: {
        'Content-Type': entry.type,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store',
      },
    });
  },
};
