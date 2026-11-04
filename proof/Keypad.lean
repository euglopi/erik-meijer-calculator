import Std

set_option maxRecDepth 8192
set_option maxHeartbeats 4000000

namespace KeypadProof

-- Float expressions record the arithmetic sent to the host. The two predicates
-- needed for control flow are inputs, so the proof covers every outcome.
inductive Number where
  | left | right | zero | hundred
  | add (a b : Number) | sub (a b : Number) | mul (a b : Number) | div (a b : Number)
  deriving BEq, DecidableEq, Repr

inductive Effect where
  | clear | enter (key : Int) (fresh pending : Bool) | erase | sign
  | percent (value : Number) | result (value : Number) (op failure : Int) | queue (op : Int)
  deriving DecidableEq, Repr

structure Inputs where
  accepted : Bool
  nonfinite : Bool
  rightZero : Bool

inductive Value where
  | int (n : Int) | num (n : Number)
  deriving Inhabited, DecidableEq, Repr

def bit (b : Bool) : Value := .int (if b then 1 else 0)

def Value.asInt : Value → Option Int
  | .int n => some n
  | _ => none

def Value.test (v : Value) : Option Bool := do
  return (← v.asInt) != 0

inductive Op where
  | eq | ne | le | ge | and | or | add | sub | mul | div | floatEq | floatNe
  deriving Repr

-- Folded WebAssembly instructions emitted by the compiler for this module.
inductive Instr where
  | const (v : Value)
  | localGet (i : Nat) | globalGet (i : Nat)
  | localTee (i : Nat) (body : Instr) | globalSet (i : Nat) (body : Instr)
  | bin (op : Op) (a b : Instr) | eqz (body : Instr)
  | select (a b cond : Instr)
  | branch (cond : Instr) (yes no : List Instr)
  | call (name : Nat) (args : List Instr)
  | ret | drop (body : Instr)

structure Func where
  locals : Nat
  body : List Instr

structure Machine where
  globals : Array Value
  locals : Array Value := #[]
  effects : List Effect := []

abbrev VM := StateT Machine Option
abbrev Run := ExceptT Unit VM

def applyOp (input : Inputs) : Op → Value → Value → Option Value
  | .eq, .int a, .int b => some (bit (a == b))
  | .ne, .int a, .int b => some (bit (a != b))
  | .le, .int a, .int b => some (bit (a <= b))
  | .ge, .int a, .int b => some (bit (a >= b))
  -- These bitwise opcodes occur only on the Boolean results of comparisons.
  | .and, .int a, .int b => if (a == 0 || a == 1) && (b == 0 || b == 1)
                           then some (bit (a != 0 && b != 0)) else none
  | .or, .int a, .int b => if (a == 0 || a == 1) && (b == 0 || b == 1)
                          then some (bit (a != 0 || b != 0)) else none
  | .add, .num a, .num b => some (.num (.add a b))
  | .sub, .num a, .num b => some (.num (.sub a b))
  | .mul, .num a, .num b => some (.num (.mul a b))
  | .div, .num a, .num b => some (.num (.div a b))
  | .floatEq, .num .right, .num .zero => some (bit input.rightZero)
  -- x - x differs from zero exactly when x is NaN or infinite.
  | .floatNe, .num (.sub a b), .num .zero =>
    if a == b then some (bit input.nonfinite) else none
  | _, _, _ => none

def emit (e : Effect) : VM Value := do
  modify fun m => { m with effects := m.effects ++ [e] }
  return .int 0

-- Import slots have a fixed contract validated by the translation script.
def hostCall (input : Inputs) : Nat → List Value → VM Value
  | 0, [.int 0] => pure (.num .right)
  | 0, [.int 1] => pure (.num .left)
  | 1, [] => emit .sign
  | 2, [.num value, .int op, .int failure] => emit (.result value op failure)
  | 3, [.int op] => emit (.queue op)
  | 4, [.num value] => emit (.percent value)
  | 5, [] => emit .erase
  | 6, [.int key, .int fresh, .int pending] => do
    let _ ← emit (.enter key (fresh != 0) (pending != 0))
    return bit input.accepted
  | 7, [] => emit .clear
  | _, _ => failure

def fromOption {α : Type} (x : Option α) : Run α :=
  ExceptT.lift (fun m => x.map fun a => (a,m))

mutual
  def eval (funcs : Array Func) (input : Inputs) : Nat → Instr → Run Value
    | 0, _ => fromOption none
    | n+1, instr => do
      let go := eval funcs input n
      match instr with
      | .const v => pure v
      | .localGet i => fromOption (← get : Machine).locals[i]?
      | .globalGet i => fromOption (← get : Machine).globals[i]?
      | .localTee i x =>
        let v ← go x
        modify fun m => { m with locals := m.locals.set! i v }
        return v
      | .globalSet i x =>
        let v ← go x
        modify fun m => { m with globals := m.globals.set! i v }
        return .int 0
      | .bin op a b =>
        let av ← go a
        let bv ← go b
        fromOption (applyOp input op av bv)
      | .eqz x => return bit (!(← fromOption (← go x).test))
      | .select a b cond =>
        let av ← go a
        let bv ← go b
        if ← fromOption (← go cond).test then pure av else pure bv
      | .branch cond yes no =>
        let take ← fromOption (← go cond).test
        evalSeq funcs input n (if take then yes else no)
      | .call slot args =>
        let values ← evalArgs funcs input n args
        if slot < 8 then ExceptT.lift (hostCall input slot values) else
          let f ← fromOption funcs[slot - 8]?
          let saved := (← get : Machine).locals
          modify fun m => { m with locals := values.toArray ++ Array.replicate f.locals (.int 0) }
          let result ← ExceptT.lift ((evalSeq funcs input n f.body).run)
          modify fun m => { m with locals := saved }
          match result with
          | .ok v => pure v
          | .error () => pure (.int 0)
      | .ret => throw ()
      | .drop x =>
        let _ ← go x
        return .int 0

  def evalSeq (funcs : Array Func) (input : Inputs) : Nat → List Instr → Run Value
    | 0, _ => fromOption none
    | _+1, [] => pure (.int 0)
    | n+1, [x] => eval funcs input n x
    | n+1, x::y::xs => do
      let _ ← eval funcs input n x
      evalSeq funcs input n (y::xs)

  def evalArgs (funcs : Array Func) (input : Inputs) : Nat → List Instr → Run (List Value)
    | 0, _ => fromOption none
    | _+1, [] => pure []
    | n+1, x::xs => do
      let v ← eval funcs input n x
      let vs ← evalArgs funcs input n xs
      return v::vs
end

inductive Operator where
  | add | subtract | multiply | divide
  deriving DecidableEq, Repr

def Operator.code : Operator → Int
  | .add => 43 | .subtract => 8722 | .multiply => 215 | .divide => 247

def Operator.formula : Operator → Number
  | .add => .add .left .right
  | .subtract => .sub .left .right
  | .multiply => .mul .left .right
  | .divide => .div .left .right

inductive Key where
  | digit (n : Fin 10) | dot | clear | erase | sign | percent | equals | operator (op : Operator)

def Key.code : Key → Int
  | .digit n => 48 + (n.val : Int)
  | .dot => 46 | .clear => 65 | .erase => 9003 | .sign => 177 | .percent => 37 | .equals => 61
  | .operator op => op.code

structure State where
  pending : Option Operator := none
  fresh : Bool := false
  failed : Bool := false
  deriving DecidableEq, Repr

def State.op (s : State) : Int := (s.pending.map Operator.code).getD 0

def State.globals (s : State) : Array Value := #[.int s.op, bit s.fresh, bit s.failed]

structure Step where
  state : State
  effects : List Effect
  deriving DecidableEq, Repr

def entered (key : Key) (input : Inputs) (s : State) : Step :=
  let ready : State := if s.failed then {} else s
  ⟨{ ready with fresh := ready.fresh && !input.accepted },
    (if s.failed then [.clear] else []) ++ [.enter key.code ready.fresh ready.pending.isSome]⟩

def complete (op : Operator) (input : Inputs) : Step :=
  let failure := if input.nonfinite then if op == .divide && input.rightZero then 1 else 2 else 0
  ⟨{ fresh := !input.nonfinite, failed := input.nonfinite }, [.result op.formula op.code failure]⟩

def unary (s : State) (effect : Effect) : Step :=
  if s.failed || (s.pending.isSome && s.fresh) then ⟨s, []⟩
  else ⟨{ s with fresh := false }, [effect]⟩

-- Rules for a working keypad: operators queue a calculation, an operator can
-- finish a pending pair, and only digits, decimal or AC recover from errors.
def spec (s : State) (key : Key) (input : Inputs) : Step :=
  match key with
  | .clear => ⟨{}, [.clear]⟩
  | .digit n => entered (.digit n) input s
  | .dot => entered .dot input s
  | .erase => ⟨s, if s.failed || s.fresh then [] else [.erase]⟩
  | .sign => unary s .sign
  | .percent => unary s (.percent (.div .right .hundred))
  | .equals =>
    match s.pending with
    | some op => if s.failed || s.fresh then ⟨s, []⟩ else complete op input
    | none => ⟨s, []⟩
  | .operator op =>
    if s.failed then ⟨s, []⟩ else
      let finished : Step := match s.pending with
        | some old => if s.fresh then ⟨s, []⟩ else complete old input
        | none => ⟨s, []⟩
      if finished.state.failed then finished
      else ⟨{ pending := some op, fresh := true }, finished.effects ++ [.queue op.code]⟩

-- GENERATED WASM

def wasmStep (globals : Array Value) (key : Key) (input : Inputs) :
    Option (Array Value × List Effect) := do
  let (_, m) ← ((eval wasmFuncs input 96 (.call wasmPress [.const (.int key.code)])).run).run
    { globals }
  return (m.globals, m.effects)

def agrees (op : Option Operator) (key : Key) : Prop :=
  ∀ (fresh failed accepted nonfinite rightZero : Bool),
    let state : State := ⟨op, fresh, failed⟩
    let input : Inputs := ⟨accepted, nonfinite, rightZero⟩
    let expected := spec state key input
    wasmStep state.globals key input = some (expected.state.globals, expected.effects)

private theorem all_keys (op : Option Operator) (key : Key) : agrees op key := by
  cases op with
  | none =>
    cases key
    case digit n => revert n; unfold agrees; decide +kernel
    case operator operation => cases operation <;> (unfold agrees; decide +kernel)
    all_goals unfold agrees; decide +kernel
  | some op =>
    cases op <;> cases key
    all_goals
      first
      | (rename_i n; revert n; unfold agrees; decide +kernel)
      | (rename_i operation; cases operation <;> (unfold agrees; decide +kernel))
      | (unfold agrees; decide +kernel)

theorem wasm_press_refines_spec (state : State) (key : Key) (input : Inputs) :
    let expected := spec state key input
    wasmStep state.globals key input = some (expected.state.globals, expected.effects) := by
  exact all_keys state.pending key state.fresh state.failed input.accepted input.nonfinite input.rightZero

def specSteps (state : State) : List (Key × Inputs) → Array Value × List Effect
  | [] => (state.globals, [])
  | (key, input) :: rest =>
    let step := spec state key input
    let (globals, effects) := specSteps step.state rest
    (globals, step.effects ++ effects)

def wasmSteps (globals : Array Value) : List (Key × Inputs) → Option (Array Value × List Effect)
  | [] => some (globals, [])
  | (key, input) :: rest => do
    let (next, first) ← wasmStep globals key input
    let (final, remaining) ← wasmSteps next rest
    return (final, first ++ remaining)

theorem wasm_sequences_refine_spec (state : State) (keys : List (Key × Inputs)) :
    wasmSteps state.globals keys = some (specSteps state keys) := by
  induction keys generalizing state with
  | nil => rfl
  | cons entry rest ih =>
    obtain ⟨key, input⟩ := entry
    rw [wasmSteps, wasm_press_refines_spec]
    change (do
      let (final, remaining) ← wasmSteps (spec state key input).state.globals rest
      pure (final, (spec state key input).effects ++ remaining)) = _
    rw [ih]
    rfl

def wasmIsPending (s : State) : Option (Bool × Array Value × List Effect) := do
  let (result, m) ← ((eval wasmFuncs ⟨false, false, false⟩ 96 (.call wasmPending [])).run).run
    { globals := s.globals }
  let value ← result.toOption
  return (← value.test, m.globals, m.effects)

theorem wasm_pending_refines_spec (state : State) :
    wasmIsPending state = some (state.pending.isSome, state.globals, []) := by
  obtain ⟨op, fresh, failed⟩ := state
  cases fresh <;> cases failed <;> cases op
  all_goals first | rfl | (rename_i op; cases op <;> rfl)

#print axioms wasm_press_refines_spec
#print axioms wasm_sequences_refine_spec
#print axioms wasm_pending_refines_spec

end KeypadProof
