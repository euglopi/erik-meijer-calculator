Install Lean with Elan and run `npm ci` and `npm run prove` from the calculator
directory. The toolchain file pins Lean 4.19.0. Set `LEAN` to the path of a
standalone Lean binary if you use one. The check also needs Python 3.

The checker rebuilds the calculator, extracts the exact WebAssembly bytes
embedded in the production startup page, and disassembles them with Binaryen.
It translates the supported instructions into the Lean interpreter in
[Keypad.lean](Keypad.lean). The translator rejects unknown instructions and
unexpected imports, exports, or global initializers.

Lean checks that for every supported key, every modeled calculator state, and
every response from the host, the compiled keypad and the independent spec
leave the same internal state and issue the same display actions in the same
order. The spec includes chained operations, percent, sign, delete, clear,
and recovery after a calculation error. It records the arithmetic expression
sent to the host, so an incorrect operator fails the check. The sequence
theorem extends the result to any finite sequence of supported key presses.
A separate theorem checks the pending-operation query and its lack of side
effects. The proof uses kernel reduction (`decide +kernel`).

The proof assumes that the disassembler and translator faithfully represent
the binary and that the browser implements WebAssembly arithmetic. Float
expressions are compared symbolically. The proof treats whether the right
operand is zero and whether a result is finite as inputs, and covers both
answers to each. The JavaScript text adapter, decimal conversion and
rounding, browser rendering, server binary, and help chat are outside this
proof.

## TLA+ progress check

The [progress model](CalculatorProgress.tla) covers a working keypad and one
browser tab. It models the help download, opening and closing help, sending a
question, up to two model tool calls, and a response that succeeds, fails, or
stalls during upload, processing, or download.

Run with Java and [TLC](https://github.com/tlaplus/tlaplus/releases/tag/v1.7.4):

```sh
cd proof
java -jar "$TLA2TOOLS_JAR" -metadir "$(mktemp -d)" -config CalculatorProgress.cfg CalculatorProgress.tla
```

The fixed configuration checks every reachable state with deadlock detection
enabled. It also checks that the keypad remains usable and that waiting for help
or a chat reply always ends in success or retry. The liveness checks assume the
browser eventually runs its timeout handlers. They make no progress assumption
about the network or OpenAI. The model abstracts elapsed time, browser internals,
and server work that might continue after a client aborts.

Run the same command with `WithoutHelpDeadline.cfg` or
`WithoutChatDeadline.cfg` to reproduce the old hangs. Each configuration leaves
one timeout out and produces a counterexample to the corresponding recovery
property. The app now lets the user retry a stalled help download after 10
seconds of active browser time and restores a stalled chat draft after 25.
