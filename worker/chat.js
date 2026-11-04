import { readJson } from './read-json.js';

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function handleChat(request, env, help) {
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
  if (
    !Array.isArray(messages) || messages.length < 1 || messages.length > 9 ||
    messages.length % 2 === 0 ||
    !messages.every((message, index) =>
      message && message.role === (index % 2 === 0 ? 'user' : 'assistant') &&
      typeof message.content === 'string' && message.content.trim().length > 0 &&
      message.content.length <= (index % 2 === 0 ? 1000 : 2500),
    )
  ) {
    return json({ error: 'Enter a question of up to 1,000 characters.' }, 400);
  }

  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Authorization': 'Bearer ' + env.OPENAI_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        instructions: [
          'You are the help assistant inside this calculator. Use the guide below to answer only questions about using this calculator.',
          'Give short, plain-text steps with the actual keypad labels. The calculator evaluates chained operations in keypad order. Do not claim you can see or change the user’s display. For unrelated questions, offer calculator help.',
          help,
        ].join('\n\n'),
        input: messages.map(({ role, content }) => ({ role, content })),
        max_output_tokens: 300,
        store: false,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 429) {
      return json({ error: 'Help chat is busy. Try again in a moment.' }, 429);
    }
    if (!response.ok) throw new Error('Upstream request failed');
    const result = await response.json();
    const answer = (result.output ?? [])
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
      .filter((item) => item.type === 'output_text' && typeof item.text === 'string')
      .map((item) => item.text)
      .join('\n').trim();
    if (!answer || result.status !== 'completed') throw new Error('No complete answer');
    return json({ answer: answer.slice(0, 2500) });
  } catch {
    return json({ error: 'Could not get a reply. Try again or read the help guide.' }, 502);
  }
}
