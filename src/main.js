import { setupChat } from './chat.js';
import { instantiateApp } from './wasm-host.js';
import moduleUrl from '../.wasm-build/app.wasm?url';

const equation = document.querySelector('.equation');
const output = document.querySelector('output');
const buttons = document.querySelectorAll('.keypad button');

async function start() {
  const module = await WebAssembly.compileStreaming(fetch(moduleUrl));
  const wasm = await instantiateApp(module);
  setupChat(wasm);

  function press(key) {
    const [value, calculation, style] = wasm.press(key);
    if (output.textContent !== value) output.textContent = value;
    if (equation.textContent !== calculation) equation.textContent = calculation;
    if (output.className !== style) output.className = style;
  }

  for (const button of buttons) {
    button.addEventListener('click', () => press(button.textContent));
  }

  window.addEventListener('keydown', (event) => {
    if (event.target.closest?.('.help-chat, .help-launch')) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (event.key === 'Enter' && event.target.closest?.('button:focus-visible')) return;

    const key = wasm.keyboardKey(event.key);
    if (!key) return;
    event.preventDefault();
    press(key);
  });
}

start().catch(() => {
  output.className = 'error';
  output.textContent = 'Could not start the calculator. Reload to try again.';
  for (const button of [...buttons, document.querySelector('.help-launch')]) button.disabled = true;
});
