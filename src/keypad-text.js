// The host stores the display text and converts between strings and numbers.
// The Wasm keypad decides which operation to perform and when.
const char = String.fromCharCode;
const format = value => String(Number(value.toPrecision(12)));

export function keypadText() {
  let value = '0', left = '', equation = '', error = '';
  return {
    host: {
      clear() {
        value = '0';
        left = equation = error = '';
      },
      enter(code, next, pending) {
        const key = char(code);
        const entry = next ? '0' : value;
        if ((key === '.' && entry.includes('.')) || entry.length >= 15) return false;
        value = key === '.' ? entry + key : entry === '0' ? key : entry === '-0' ? '-' + key : entry + key;
        if (!pending) equation = '';
        return true;
      },
      erase() {
        if (value.includes('e')) return;
        const shorter = value.slice(0, -1);
        value = !shorter || shorter === '-' ? '0' : shorter;
      },
      sign() { value = value.startsWith('-') ? value.slice(1) : '-' + value; },
      read(useLeft) { return Number(useLeft ? left : value); },
      percent(number) { value = format(number); },
      result(number, operation, failure) {
        if (failure) {
          value = '0';
          left = equation = '';
          error = failure === 1 ? 'Cannot divide by zero' : 'Result out of range';
          return;
        }
        equation = left + ' ' + char(operation) + ' ' + value + ' =';
        value = format(number);
      },
      queue(operation) {
        left = value;
        equation = value + ' ' + char(operation);
      },
    },
    display() {
      return [error || value.replace(/^-/, '−'), equation, error ? 'error' : value.length > 11 ? 'small' : ''];
    },
  };
}
