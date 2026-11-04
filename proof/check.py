"""Translate the built keypad's supported Wasm subset, then run Lean."""
import base64
import os
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)

IMPORTS = [
    ("read", [["param", "i32"], ["result", "f64"]]),
    ("sign", []),
    ("result", [["param", "f64", "i32", "i32"]]),
    ("queue", [["param", "i32"]]),
    ("percent", [["param", "f64"]]),
    ("erase", []),
    ("enter", [["param", "i32", "i32", "i32"], ["result", "i32"]]),
    ("clear", []),
]
OPS = {
    "i32.eq": "eq", "i32.ne": "ne", "i32.le_s": "le", "i32.ge_s": "ge",
    "i32.and": "and", "i32.or": "or", "f64.add": "add", "f64.sub": "sub",
    "f64.mul": "mul", "f64.div": "div", "f64.eq": "floatEq", "f64.ne": "floatNe",
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def parse(text):
    tokens = re.findall(r'"[^"]*"|[^\s()]+|[()]', text)
    stack = [[]]
    for token in tokens:
        if token == "(":
            stack.append([])
        elif token == ")":
            child = stack.pop()
            stack[-1].append(child)
        else:
            stack[-1].append(token)
    require(len(stack) == 1 and len(stack[0]) == 1, "Unexpected WAT structure")
    return stack[0][0]


def slot(name, prefix):
    require(name.startswith(prefix) and name[len(prefix):].isdigit(), f"Invalid reference: {name}")
    return int(name[len(prefix):])


def instructions(nodes):
    return "[" + ", ".join(translate(node) for node in nodes) + "]"


def translate(node):
    op, *args = node
    if op in OPS and len(args) == 2:
        return f"(.bin .{OPS[op]} {translate(args[0])} {translate(args[1])})"
    if op == "i32.const" and len(args) == 1:
        value = int(args[0])
        require(0 <= value <= 2**31 - 1, "Constant outside the modeled signed i32 range")
        return f"(.const (.int {value}))"
    if op == "f64.const" and args in (["0"], ["100"]):
        return f"(.const (.num .{'zero' if args[0] == '0' else 'hundred'}))"
    if op in ("local.get", "global.get") and len(args) == 1:
        scope = op.split(".")[0]
        return f"(.{scope}Get {slot(args[0], '$' if scope == 'local' else '$global$')})"
    if op in ("local.tee", "global.set") and len(args) == 2:
        name = "localTee" if op == "local.tee" else "globalSet"
        return f"(.{name} {slot(args[0], '$' if name == 'localTee' else '$global$')} {translate(args[1])})"
    if op in ("i32.eqz", "drop") and len(args) == 1:
        return f"(.{'eqz' if op == 'i32.eqz' else 'drop'} {translate(args[0])})"
    if op == "select" and len(args) == 3:
        return "(.select " + " ".join(map(translate, args)) + ")"
    if op == "if":
        if args[0] == ["result", "i32"]:
            args = args[1:]
        require(2 <= len(args) <= 3 and args[1][0] == "then" and
                (len(args) == 2 or args[2][0] == "else"), "Unexpected if structure")
        return f"(.branch {translate(args[0])} {instructions(args[1][1:])} {instructions(args[2][1:] if len(args) == 3 else [])})"
    if op == "call" and args:
        name, *operands = args
        index = slot(name, "$fimport$") if name.startswith("$fimport$") else 8 + slot(name, "$")
        return f"(.call {index} {instructions(operands)})"
    if op == "return" and not args:
        return ".ret"
    raise ValueError(f"Unsupported Wasm instruction: {op}")


def generate(module):
    require(module[0] == "module", "Expected a module")
    imports, globals_, funcs, exports = [], [], [], {}
    for kind, *parts in module[1:]:
        if kind == "type":
            continue  # Signatures are expanded by wasm-dis where they are used.
        if kind == "import":
            namespace, name, func = parts
            index = len(imports)
            require(index < len(IMPORTS), "Unexpected import")
            expected, signature = IMPORTS[index]
            require(namespace == '"host"' and name == f'"{expected}"' and
                    func == ["func", f"$fimport${index}", *signature], f"Unexpected import: {name}")
            imports.append(name)
        elif kind == "global":
            require(parts == [f"$global${len(globals_)}", ["mut", "i32"], ["i32.const", "0"]],
                    "Expected a zero-initialized i32 global")
            globals_.append(parts)
        elif kind == "func":
            name, *body = parts
            require(slot(name, "$") == len(funcs), "Unexpected function numbering")
            signature, locals_ = [], 0
            while body and body[0][0] in ("param", "result"):
                signature.append(body.pop(0))
            while body and body[0][0] == "local":
                require(body.pop(0) == ["local", f"${len([x for x in signature if x[0] == 'param']) + locals_}", "f64"],
                        "Unexpected local type or numbering")
                locals_ += 1
            funcs.append((signature, f"⟨{locals_}, {instructions(body)}⟩"))
        elif kind == "export":
            name, func = parts
            require(func[0] == "func" and name not in exports, "Unexpected export")
            exports[name] = slot(func[1], "$")
        else:
            raise ValueError(f"Unsupported Wasm declaration: {kind}")
    require(len(imports) == 8 and len(globals_) == 3, "Unexpected Wasm interface")
    require(set(exports) == {'"press"', '"isPending"'}, "Unexpected exports")
    press, pending = exports['"press"'], exports['"isPending"']
    require(funcs[press][0] == [["param", "$0", "i32"]] and funcs[pending][0] == [["result", "i32"]],
            "Unexpected keypad signatures")
    definitions = ",\n  ".join(body for _, body in funcs)
    return (f"def wasmFuncs : Array Func := #[\n  {definitions}\n]\n"
            f"def wasmPress : Nat := {press + 8}\ndef wasmPending : Nat := {pending + 8}\n")


def main():
    # Read the exact module in the production startup page, not a proof-only build.
    html = Path("dist/client/index.html").read_text()
    modules = re.findall(r"data:application/wasm;base64,([A-Za-z0-9+/=]+)", html)
    require(len(modules) == 1, "Expected one Wasm keypad in the production startup page")
    artifact = base64.b64decode(modules[0], validate=True)
    require(artifact == Path(".wasm-build/keypad.wasm").read_bytes(),
            "The page and build output contain different keypad modules")
    with tempfile.TemporaryDirectory(prefix="calculator-proof-") as folder:
        module = Path(folder) / "keypad.wasm"
        module.write_bytes(artifact)
        wat = subprocess.check_output(["node", "node_modules/binaryen/bin/wasm-dis", str(module)], text=True)
        proof = Path("proof/Keypad.lean").read_text()
        generated = Path(folder) / "Keypad.lean"
        generated.write_text(proof.replace("-- GENERATED WASM", generate(parse(wat))))
        subprocess.run([os.environ.get("LEAN", "lean"), "-DwarningAsError=true", str(generated)], check=True)
    print("Lean checked the WebAssembly keypad against its specification.")


if __name__ == "__main__":
    main()
