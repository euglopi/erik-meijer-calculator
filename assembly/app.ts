// Keep the browser's decimal formatting at the host boundary. Arithmetic and
// calculator state transitions are shared by the keypad and the MCP worker.
@external("host", "formatNumber")
declare function formatNumber(number: f64): string;

function decimalDigit(code: i32): bool {
  return code >= 48 && code <= 57;
}

// Some keypad sequences can extend a displayed exponent. Reject any trailing
// junk, as Number() did in the original calculator.
function readNumber(text: string): f64 {
  let i = text.startsWith('-') ? 1 : 0;
  let digits = 0;
  while (i < text.length && decimalDigit(text.charCodeAt(i))) {
    i++;
    digits++;
  }
  if (i < text.length && text.charAt(i) == '.') {
    i++;
    while (i < text.length && decimalDigit(text.charCodeAt(i))) {
      i++;
      digits++;
    }
  }
  if (digits == 0) return NaN;
  if (i < text.length && text.charAt(i) == 'e') {
    i++;
    if (i < text.length && (text.charAt(i) == '-' || text.charAt(i) == '+')) i++;
    const start = i;
    while (i < text.length && decimalDigit(text.charCodeAt(i))) i++;
    if (i == start) return NaN;
  }
  return i == text.length ? parseFloat(text) : NaN;
}

class Calculator {
  value: string = '0';
  left: string = '';
  operator: string = '';
  next: bool = false;
  equation: string = '';
  error: string = '';

  clear(): void {
    this.value = '0';
    this.left = '';
    this.operator = '';
    this.next = false;
    this.equation = '';
    this.error = '';
  }

  finish(): bool {
    const left = this.left, operator = this.operator, right = this.value;
    const a = readNumber(left), b = readNumber(right);
    let number: f64;
    if (operator == '+') number = a + b;
    else if (operator == '−') number = a - b;
    else if (operator == '×') number = a * b;
    else number = a / b;
    this.clear();
    if (!isFinite(number)) {
      this.error = operator == '÷' && b == 0 ? 'Cannot divide by zero' : 'Result out of range';
      return false;
    }
    this.value = formatNumber(number);
    this.next = true;
    this.equation = left + ' ' + operator + ' ' + right + ' =';
    return true;
  }

  press(key: string): void {
    if (key == 'AC') {
      this.clear();
      return;
    }
    const digit = key.length == 1 && decimalDigit(key.charCodeAt(0));
    if (this.error.length > 0) {
      if (!digit && key != '.') return;
      this.clear();
    }
    if (digit || key == '.') {
      const value = this.next ? '0' : this.value;
      if ((key == '.' && value.includes('.')) || value.length >= 15) return;
      if (key != '.' && value == '0') this.value = key;
      else if (key != '.' && value == '-0') this.value = '-' + key;
      else this.value = value + key;
      this.next = false;
      if (this.operator.length == 0) this.equation = '';
      return;
    }
    if (key == '⌫') {
      if (this.next || this.value.includes('e')) return;
      const value = this.value.slice(0, -1);
      this.value = value == '-' || value.length == 0 ? '0' : value;
      return;
    }
    if (key == '±' || key == '%') {
      if (this.operator.length > 0 && this.next) return;
      this.value = key == '±'
        ? (this.value.startsWith('-') ? this.value.slice(1) : '-' + this.value)
        : formatNumber(readNumber(this.value) / 100);
      this.next = false;
      return;
    }
    if (key == '=') {
      if (this.operator.length > 0 && !this.next) this.finish();
      return;
    }
    if (key == '+' || key == '−' || key == '×' || key == '÷') {
      if (this.operator.length > 0 && !this.next && !this.finish()) return;
      this.left = this.value;
      this.operator = key;
      this.next = true;
      this.equation = this.value + ' ' + key;
    }
  }

  display(): string {
    if (this.error.length > 0) return this.error;
    return this.value.startsWith('-') ? '−' + this.value.slice(1) : this.value;
  }
}

const calculator = new Calculator();
const keypad = '0123456789.+−×÷±%=⌫'.split('');
keypad.push('AC');

export function keyboardKey(key: string): string {
  if (key == '*') return '×';
  if (key == '/') return '÷';
  if (key == '-') return '−';
  if (key == 'Enter') return '=';
  if (key == 'Escape') return 'AC';
  if (key == 'Backspace') return '⌫';
  return keypad.includes(key) ? key : '';
}

export function press(key: string): string[] {
  calculator.press(key);
  const style = calculator.error.length > 0 ? 'error' : calculator.value.length > 11 ? 'small' : '';
  return [calculator.display(), calculator.equation.length > 0 ? calculator.equation : '\u00a0', style];
}

export function keypadLabels(): string[] {
  return keypad;
}

// Tool results distinguish a text error, an allowlisted file, and a calculation.
export function executeTool(name: string, file: string, keys: string[], count: i32): string[] {
  if (name == 'calculator_help' && count == 0) return ['file', '/help.md'];
  // Older MCP clients may still send the source name from the previous build.
  if (file == 'calculate.js') file = 'app.ts';
  if (name == 'calculator_source' && count == 1 &&
      ['index.html', 'app.ts', 'main.js', 'style.css'].includes(file)) {
    return ['file', '/source/' + file];
  }
  if (name == 'calculator_run' && count == 1) {
    if (keys.length < 1 || keys.length > 128) return ['error', 'Pass 1 to 128 valid keypad labels in keys.'];
    const run = new Calculator();
    for (let i = 0; i < keys.length; i++) {
      if (!keypad.includes(keys[i])) return ['error', 'Pass 1 to 128 valid keypad labels in keys.'];
      run.press(keys[i]);
    }
    return [run.error.length > 0 ? 'calculation-error' : 'calculation', run.display(), run.equation,
      run.operator.length > 0 ? 'true' : 'false'];
  }
  return ['error', 'Unknown tool or invalid arguments.'];
}

let chatOpen = false;
let pending = '';
const messages: string[] = [];

export function setChatOpen(open: bool): void { chatOpen = open; }
export function isChatOpen(): bool { return chatOpen; }

export function startQuestion(content: string): string[] {
  const question = content.trim();
  if (pending.length > 0 || question.length == 0 || question.length > 1000) return [];
  pending = question;
  const history = messages.slice(max(0, messages.length - 8));
  history.push(question);
  return history;
}

export function acceptAnswer(answer: string): void {
  if (messages.length >= 10) messages.splice(0, 2);
  messages.push(pending);
  messages.push(answer);
  pending = '';
}

export function retryQuestion(): string {
  const question = pending;
  pending = '';
  return question;
}

export function validConversation(roles: string[], content: string[]): bool {
  const size = content.length;
  if (size < 1 || size > 9 || size % 2 == 0 || roles.length != size) return false;
  for (let i = 0; i < size; i++) {
    const user = i % 2 == 0;
    if (roles[i] != (user ? 'user' : 'assistant') || content[i].trim().length == 0 ||
        content[i].length > (user ? 1000 : 2500)) return false;
  }
  return true;
}

export function agentInstructions(): string {
  return 'You are the help assistant inside this calculator. Answer only questions about using this calculator. ' +
    'Use calculator_help for the guide and shortcuts. Use calculator_run to check a concrete keypad example before giving its result. ' +
    'Use calculator_source when the guide does not explain the behavior. Give short plain-text steps with the actual keypad labels. ' +
    'Do not claim to see or change the user’s display. If the tools do not establish an answer, say so.';
}

export function toolBudget(): i32 { return 2; }

// The HTTP adapter sends model requests. The module decides when a turn ends.
export function nextAgentStep(status: string, calls: i32, remaining: i32): i32 {
  if (status != 'completed' || calls > 1 || (calls > 0 && remaining == 0)) return -1;
  return calls == 0 ? 0 : 1;
}
