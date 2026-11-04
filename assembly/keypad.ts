// Keys use their Unicode code points. AC uses its first letter.
const enum Key {
  Clear = 65,
  Dot = 46,
  Add = 43,
  Subtract = 8722,
  Multiply = 215,
  Divide = 247,
  Equals = 61,
  Delete = 9003,
  Sign = 177,
  Percent = 37,
}

@external("host", "clear") declare function clearText(): void;
@external("host", "enter") declare function enter(key: i32, next: bool, pending: bool): bool;
@external("host", "erase") declare function erase(): void;
@external("host", "sign") declare function sign(): void;
@external("host", "read") declare function read(left: bool): f64;
@external("host", "percent") declare function percent(value: f64): void;
@external("host", "result") declare function result(value: f64, operation: i32, error: i32): void;
@external("host", "queue") declare function queue(operation: i32): void;

let operator = 0;
let next = false;
let failed = false;

function clear(): void {
  operator = 0;
  next = false;
  failed = false;
  clearText();
}

function finish(): bool {
  const a = read(true), b = read(false);
  let value: f64;
  if (operator == Key.Add) value = a + b;
  else if (operator == Key.Subtract) value = a - b;
  else if (operator == Key.Multiply) value = a * b;
  else value = a / b;
  failed = !isFinite(value);
  result(value, operator, failed ? (operator == Key.Divide && b == 0 ? 1 : 2) : 0);
  operator = 0;
  next = !failed;
  return !failed;
}

export function press(key: i32): void {
  if (key == Key.Clear) {
    clear();
    return;
  }
  if ((key >= 48 && key <= 57) || key == Key.Dot) {
    if (failed) clear();
    if (enter(key, next, operator != 0)) next = false;
    return;
  }
  if (failed) return;
  if (key == Key.Delete) {
    if (!next) erase();
    return;
  }
  if (key == Key.Sign || key == Key.Percent) {
    if (operator != 0 && next) return;
    if (key == Key.Sign) sign();
    else percent(read(false) / 100);
    next = false;
    return;
  }
  if (key == Key.Equals) {
    if (operator != 0 && !next) finish();
    return;
  }
  if (key == Key.Add || key == Key.Subtract || key == Key.Multiply || key == Key.Divide) {
    if (operator != 0 && !next && !finish()) return;
    operator = key;
    next = true;
    queue(key);
  }
}

export function isPending(): bool {
  return operator != 0;
}
