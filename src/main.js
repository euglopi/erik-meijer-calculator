import { calculate, initial } from './calculate.js';
import './chat.js';

const shortcuts = {
  '*': '×', '/': '÷', '-': '−', Enter: '=', Escape: 'AC', Backspace: '⌫',
};
const buttons = document.querySelectorAll('.keypad button');
const equation = document.querySelector('.equation');
const output = document.querySelector('output');
const keys = new Set();
let state = initial;

function press(key) {
  const next = calculate(state, key);
  if (next === state) return;
  state = next;

  const equationText = state.equation || '\u00a0';
  const resultText = state.error || state.value.replace(/^-/, '−');
  const resultClass = state.error ? 'error' : state.value.length > 11 ? 'small' : '';

  if (equation.textContent !== equationText) equation.textContent = equationText;
  if (output.textContent !== resultText) output.textContent = resultText;
  if (output.className !== resultClass) output.className = resultClass;
}

for (const button of buttons) {
  const key = button.textContent;
  keys.add(key);
  button.addEventListener('click', () => press(key));
}

window.addEventListener('keydown', (event) => {
  if (event.target.closest?.('.help-chat, .help-launch')) return;
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  if (event.key === 'Enter' && event.target.closest?.('button:focus-visible')) return;

  const key = shortcuts[event.key] ?? event.key;
  if (!keys.has(key)) return;
  event.preventDefault();
  press(key);
});
