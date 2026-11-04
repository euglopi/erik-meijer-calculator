import { keypadText } from './keypad-text.js';
import moduleUrl from '../.wasm-build/keypad.wasm?url&inline';
import './style.css';

const equation = document.querySelector('.equation');
const output = document.querySelector('output');
const keypad = document.querySelector('.keypad');
const shortcuts = { '*': '×', '/': '÷', '-': '−', Enter: '=', Escape: 'AC', Backspace: '⌫' };
const text = keypadText();

try {
  const bytes = Uint8Array.from(atob(moduleUrl.split(',')[1]), char => char.charCodeAt(0));
  const { press } = new WebAssembly.Instance(new WebAssembly.Module(bytes), { host: text.host }).exports;
  const keys = new Set(Array.from(keypad.querySelectorAll('button'), button => button.textContent));

  function apply(key) {
    press(key.charCodeAt(0));
    const [value, calculation, style] = text.display();
    if (output.textContent !== value) output.textContent = value;
    const equationText = calculation || '\u00a0';
    if (equation.textContent !== equationText) equation.textContent = equationText;
    if (output.className !== style) output.className = style;
  }

  keypad.addEventListener('click', event => {
    if (event.target.matches('button')) apply(event.target.textContent);
  });
  window.addEventListener('keydown', event => {
    if (event.target.closest?.('.help-chat, .help-launch')) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (event.key === 'Enter' && event.target.closest?.('button:focus-visible')) return;
    const key = shortcuts[event.key] ?? event.key;
    if (!keys.has(key)) return;
    event.preventDefault();
    apply(key);
  });
} catch {
  output.className = 'error';
  output.textContent = 'Could not start the calculator. Reload to try again.';
  keypad.querySelectorAll('button').forEach(button => { button.disabled = true; });
}

const help = document.querySelector('.help-launch');
let helpAttempts = 0;
help.onclick = async () => {
  help.disabled = true;
  try {
    const signal = AbortSignal.timeout(10_000);
    const url = helpAttempts ? HELP_MODULE_URL + '?retry=' + helpAttempts : HELP_MODULE_URL;
    await Promise.race([
      import(/* @vite-ignore */ url).then(({ openHelp }) => openHelp(help, signal)),
      new Promise((_, reject) => signal.addEventListener('abort', reject, { once: true })),
    ]);
    help.onclick = null;
  } catch {
    helpAttempts++;
    help.textContent = 'Retry help';
  } finally {
    help.disabled = false;
    if (!help.onclick) help.textContent = 'Ask for help';
  }
};
