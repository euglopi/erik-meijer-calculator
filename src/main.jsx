import React, { useEffect, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { calculate, initial } from './calculate.js';
import './style.css';

const keys = [
  ['AC', 'Clear all'], ['±', 'Change sign'], ['%', 'Percent'], ['÷', 'Divide'],
  ['7'], ['8'], ['9'], ['×', 'Multiply'],
  ['4'], ['5'], ['6'], ['−', 'Subtract'],
  ['1'], ['2'], ['3'], ['+', 'Add'],
  ['0'], ['.', 'Decimal point'], ['⌫', 'Delete last digit'], ['=', 'Equals'],
];
const shortcuts = {
  '*': '×', '/': '÷', '-': '−', Enter: '=', Escape: 'AC', Backspace: '⌫',
};

function Calculator() {
  const [state, press] = useReducer(calculate, initial);

  useEffect(() => {
    function handleKey(event) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (event.key === 'Enter' && event.target.closest?.('button:focus-visible')) return;
      const key = shortcuts[event.key] ?? event.key;
      if (!keys.some(([label]) => label === key)) return;
      event.preventDefault();
      press(key);
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  return (
    <main>
      <header>
        <div className="mark" aria-hidden="true">±</div>
        <h1>Calculator</h1>
      </header>
      <section className="calculator" aria-label="Calculator">
        <div className="display">
          <div className="equation">{state.equation || '\u00a0'}</div>
          <output className={state.error ? 'error' : state.value.length > 11 ? 'small' : ''}>
            {state.error || state.value.replace(/^-/, '−')}
          </output>
        </div>
        <div className="keypad">
          {keys.map(([key, label], index) => (
            <button
              key={key}
              type="button"
              aria-label={label}
              className={key === '=' ? 'equals' : index % 4 === 3 ? 'operator' : index < 3 || key === '⌫' ? 'utility' : ''}
              onClick={() => press(key)}
            >
              {key}
            </button>
          ))}
        </div>
      </section>
      <p className="hint"><kbd>Enter</kbd> equals <span aria-hidden="true">·</span> <kbd>Esc</kbd> clears</p>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Calculator />);
