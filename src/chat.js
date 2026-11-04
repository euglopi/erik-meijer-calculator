const dialog = document.querySelector('.help-chat');
const launcher = document.querySelector('.help-launch');
const log = dialog.querySelector('.chat-log');
const form = dialog.querySelector('.chat-form');
const question = form.querySelector('textarea');
const send = form.querySelector('button');
const status = form.querySelector('.chat-status');
const messages = [];

launcher.addEventListener('click', () => {
  if (dialog.open) {
    dialog.close();
  } else {
    dialog.show();
    launcher.setAttribute('aria-expanded', 'true');
  }
});
dialog.querySelector('.chat-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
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
  const content = question.value.trim();
  if (!content || send.disabled) return;
  send.disabled = true;
  question.readOnly = true;
  question.value = '';
  status.textContent = 'Waiting for a reply…';
  const pending = showMessage('user', content);
  const history = [...messages.slice(-8), { role: 'user', content }];
  try {
    const response = await fetch('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history }),
    });
    const data = await response.json();
    if (!response.ok || typeof data.answer !== 'string') {
      status.textContent = data.error || 'Could not get a reply. Try again.';
      return;
    }
    messages.splice(0, messages.length, ...history, { role: 'assistant', content: data.answer });
    showMessage('assistant', data.answer);
    status.textContent = '';
  } catch {
    status.textContent = 'Could not get a reply. Check your connection and try again.';
  } finally {
    if (status.textContent) {
      pending.remove();
      question.value = content;
    }
    send.disabled = false;
    question.readOnly = false;
    if (dialog.open) question.focus();
  }
});
