const keypad = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '+', '−', '×', '÷', '±', '%', '=', '⌫', 'AC'];

export function keypadLabels(): string[] {
  return keypad;
}

// Tool results distinguish a text error, an allowlisted file, and validated keys.
export function executeTool(name: string, file: string, keys: string[], count: i32): string[] {
  if (name == 'calculator_help' && count == 0) return ['file', '/help.md'];
  // Older MCP clients may still send the source name from the previous build.
  if (file == 'calculate.js') file = 'keypad.ts';
  if (name == 'calculator_source' && count == 1 &&
      ['index.html', 'app.ts', 'keypad.ts', 'keypad-text.js', 'main.js', 'style.css'].includes(file)) {
    return ['file', '/source/' + file];
  }
  if (name == 'calculator_run' && count == 1) {
    if (keys.length < 1 || keys.length > 128) return ['error', 'Pass 1 to 128 valid keypad labels in keys.'];
    for (let i = 0; i < keys.length; i++) {
      if (!keypad.includes(keys[i])) return ['error', 'Pass 1 to 128 valid keypad labels in keys.'];
    }
    return ['keys'];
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
