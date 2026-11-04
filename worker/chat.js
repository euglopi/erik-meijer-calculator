import { readJson } from './read-json.js';

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

function runToolCall(call, callTool) {
  let args = null;
  try {
    args = JSON.parse(call.arguments);
  } catch {
    // The shared MCP dispatcher returns a safe error for invalid arguments.
  }
  return {
    type: 'function_call_output',
    call_id: call.call_id,
    output: JSON.stringify(callTool({ name: call.name, arguments: args })),
  };
}

export async function handleChat(request, env, wasm, tools, callTool) {
  if (request.method !== 'POST') return new Response(null, {
    status: 405, headers: { Allow: 'POST' },
  });
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  if (fetchSite && fetchSite !== 'same-origin') {
    return json({ error: 'Open the calculator to use help chat.' }, 403);
  }
  if (env.CALCULATOR_LOCAL_PREVIEW !== '1' && !request.headers.get('oai-authenticated-user-id')) {
    return json({ error: 'Sign in to use help chat.' }, 401);
  }
  if (!env.OPENAI_API_KEY) {
    return json({ error: 'Chat needs an OpenAI connection. The help guide is available below.' }, 503);
  }
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
    return json({ error: 'Send a JSON message.' }, 415);
  }

  let messages;
  try {
    ({ messages } = await readJson(request, 65_536));
  } catch (error) {
    return json({ error: 'Could not read that message.' }, error instanceof RangeError ? 413 : 400);
  }
  if (!Array.isArray(messages) || messages.length > 9 || !wasm.validConversation(
    messages.map((message) => typeof message?.role === 'string' ? message.role : ''),
    messages.map((message) => typeof message?.content === 'string' ? message.content : ''),
  )) {
    return json({ error: 'Enter a question of up to 1,000 characters.' }, 400);
  }

  try {
    const input = messages.map(({ role, content }) => ({ role, content }));
    const functions = tools.map(({ name, description, inputSchema }) => ({
      type: 'function', name, description, parameters: inputSchema, strict: true,
    }));
    const signal = AbortSignal.timeout(20_000);
    let result;

    // Allow at most two tool calls, then request the final explanation.
    for (let remaining = wasm.toolBudget(); remaining >= 0; remaining--) {
      const response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Authorization': 'Bearer ' + env.OPENAI_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4.1-mini',
          instructions: wasm.agentInstructions(),
          input,
          tools: functions,
          tool_choice: remaining > 0 ? 'auto' : 'none',
          parallel_tool_calls: false,
          max_output_tokens: 300,
          store: false,
        }),
        signal,
      });
      if (response.status === 429) {
        return json({ error: 'Help chat is busy. Try again in a moment.' }, 429);
      }
      if (!response.ok) throw new Error('Upstream request failed');
      result = await response.json();
      const calls = (result.output ?? []).filter((item) => item.type === 'function_call');
      const step = wasm.nextAgentStep(result.status ?? '', calls.length, remaining);
      if (step < 0) throw new Error('No complete answer within the tool budget');
      if (step === 0) break;
      input.push(...result.output, runToolCall(calls[0], callTool));
    }
    const answer = (result.output ?? [])
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
      .filter((item) => item.type === 'output_text' && typeof item.text === 'string')
      .map((item) => item.text)
      .join('\n').trim();
    if (!answer) throw new Error('No complete answer');
    return json({ answer: answer.slice(0, 2500) });
  } catch {
    return json({ error: 'Could not get a reply. Try again or read the help guide.' }, 502);
  }
}
