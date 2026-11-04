// Bound input even when the client omits Content-Length.
export async function readJson(request, limit) {
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  if (reader) {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new RangeError('Request is too large.');
      }
      body += decoder.decode(value, { stream: true });
    }
  }
  return JSON.parse(body + decoder.decode());
}
