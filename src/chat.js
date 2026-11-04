// The browser adapter renders messages and sends HTTP requests. WebAssembly
// owns the conversation, pending question, and retry state.
export function setupChat(wasm) {
  const dialog = document.querySelector('.help-chat');
  const launcher = document.querySelector('.help-launch');
  const log = dialog.querySelector('.chat-log');
  const form = dialog.querySelector('.chat-form');
  const question = form.querySelector('textarea');
  const send = form.querySelector('button');
  const status = form.querySelector('.chat-status');

  function toggle() {
    if (wasm.isChatOpen()) {
      dialog.close();
    } else {
      dialog.show();
      wasm.setChatOpen(true);
      launcher.setAttribute('aria-expanded', 'true');
    }
  }
  launcher.addEventListener('click', toggle);
  dialog.querySelector('.chat-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    wasm.setChatOpen(false);
    launcher.setAttribute('aria-expanded', 'false');
    launcher.focus();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
  });

  function showMessage(role, content) {
    const message = document.createElement('p');
    message.className = 'chat-message ' + role;
    message.textContent = content;
    log.append(message);
    log.scrollTop = log.scrollHeight;
    return message;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const history = wasm.startQuestion(question.value);
    wasm.__collect();
    if (!history.length) return;
    send.disabled = true;
    question.readOnly = true;
    question.value = '';
    status.textContent = 'Waiting for a reply…';
    const pending = showMessage('user', history.at(-1));
    try {
      const response = await fetch('/chat', {
        method: 'POST',
        signal: AbortSignal.timeout(25_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: history.map((content, index) => ({ role: index % 2 ? 'assistant' : 'user', content })),
        }),
      });
      const data = await response.json();
      if (!response.ok || typeof data.answer !== 'string') {
        status.textContent = data.error || 'Could not get a reply. Try again.';
        return;
      }
      wasm.acceptAnswer(data.answer);
      showMessage('assistant', data.answer);
      status.textContent = '';
    } catch {
      status.textContent = 'Could not get a reply. Check your connection and try again.';
    } finally {
      if (status.textContent) {
        pending.remove();
        question.value = wasm.retryQuestion();
      }
      wasm.__collect();
      send.disabled = false;
      question.readOnly = false;
      if (wasm.isChatOpen()) question.focus();
    }
  });
  return toggle;
}
