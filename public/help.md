# Calculator help

Use the keypad or keyboard to enter a number, choose an operation, enter the next
number, then press Equals. Enter or = calculates, Escape clears, and Backspace
deletes the last digit. Use * and / for multiplication and division.

- AC clears the calculation. ± changes a number's sign.
- % divides the displayed number by 100. For example, 80 × 25 % = gives 20.
- Chained operations run in keypad order. 2 + 3 × 4 = gives 20.
- If you divide by zero, enter a new number or press AC to recover.
- Results are rounded to 12 significant digits.

## Source for agents

- [Page and keypad](/source/index.html)
- [WebAssembly keypad and arithmetic](/source/keypad.ts)
- [Calculator display text and number conversion](/source/keypad-text.js)
- [WebAssembly chat state and tool validation](/source/app.ts)
- [Keyboard and screen updates](/source/main.js)
- [Styles](/source/style.css)

The site's MCP tools are `calculator_help`, `calculator_source`, and
`calculator_run`. Pass keypad labels in order to `calculator_run`, for example
`{"keys":["8","×","5","0","%","="]}` returns 4. Each call starts at 0 and does
not change the calculator open in the browser.
