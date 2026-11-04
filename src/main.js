import { setupChat } from './chat.js';
import { wasmImports } from './wasm-host.js';
import { instantiate } from '../.wasm-build/browser.js';
import moduleUrl from '../.wasm-build/browser.wasm?url';

const equation = document.querySelector('.equation');
const output = document.querySelector('output');
const buttons = document.querySelectorAll('.keypad button');

async function start() {
  const module = await WebAssembly.compileStreaming(fetch(moduleUrl));
  const wasm = await instantiate(module, wasmImports);
  setupChat(wasm);

  // The smaller browser runtime collects only when the host asks. Run between
  // calls, after their return values have been copied out of Wasm memory.
  let inputs = 0;
  function collectPeriodically() {
    if (++inputs % 32 === 0) wasm.__collect();
  }

  function press(key) {
    const [value, calculation, style] = wasm.press(key);
    if (output.textContent !== value) output.textContent = value;
    if (equation.textContent !== calculation) equation.textContent = calculation;
    if (output.className !== style) output.className = style;
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      press(button.textContent);
      collectPeriodically();
    });
  }

  window.addEventListener('keydown', (event) => {
    if (event.target.closest?.('.help-chat, .help-launch')) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (event.key === 'Enter' && event.target.closest?.('button:focus-visible')) return;

    const key = wasm.keyboardKey(event.key);
    collectPeriodically();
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
