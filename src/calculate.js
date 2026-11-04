const operations = {
  '+': (a, b) => a + b,
  '−': (a, b) => a - b,
  '×': (a, b) => a * b,
  '÷': (a, b) => a / b,
};

export const initial = {
  value: '0', left: null, operator: null, next: false, equation: '', error: '',
};

function result(left, operator, right) {
  const number = operations[operator](Number(left), Number(right));
  if (!Number.isFinite(number)) {
    return {
      ...initial,
      error: operator === '÷' && Number(right) === 0 ? 'Cannot divide by zero' : 'Result out of range',
    };
  }
  return {
    ...initial,
    value: String(Number(number.toPrecision(12))),
    next: true,
    equation: [left, operator, right, '='].join(' '),
  };
}

export function calculate(state, key) {
  if (key === 'AC') return initial;
  if (state.error) {
    if (/^\d$/.test(key) || key === '.') return calculate(initial, key);
    return state;
  }
  if (/^\d$/.test(key) || key === '.') {
    const value = state.next ? '0' : state.value;
    if (key === '.' && value.includes('.')) return state;
    if (value.length >= 15) return state;
    return {
      ...state,
      value: value === '0' && key !== '.' ? key : value === '-0' && key !== '.' ? '-' + key : value + key,
      next: false,
      equation: state.operator ? state.equation : '',
    };
  }
  if (key === '⌫') {
    if (state.next || state.value.includes('e')) return state;
    const value = state.value.slice(0, -1);
    return { ...state, value: value === '-' || !value ? '0' : value };
  }
  if (key === '±' || key === '%') {
    if (state.operator && state.next) return state;
    if (key === '±') {
      const value = state.value.startsWith('-') ? state.value.slice(1) : '-' + state.value;
      return { ...state, value, next: false };
    }
    const number = Number(state.value) / 100;
    return { ...state, value: String(Number(number.toPrecision(12))), next: false };
  }
  if (key === '=') {
    if (!state.operator || state.next) return state;
    return result(state.left, state.operator, state.value);
  }
  if (Object.hasOwn(operations, key)) {
    const current = state.operator && !state.next
      ? result(state.left, state.operator, state.value)
      : state;
    if (current.error) return current;
    return {
      ...initial,
      value: current.value,
      left: current.value,
      operator: key,
      next: true,
      equation: [current.value, key].join(' '),
    };
  }
  return state;
}
