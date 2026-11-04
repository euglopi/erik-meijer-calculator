------------------------ MODULE CalculatorProgress ------------------------
EXTENDS Naturals

CONSTANTS HelpDeadline, ChatDeadline, ToolBudget

VARIABLES help, chat, io, toolsLeft, question, keypad

vars == <<help, chat, io, toolsLeft, question, keypad>>

HelpBusy == help \in {"loading", "stalled"}
ChatBusy == chat = "waiting"

Init ==
    /\ help = "unloaded"
    /\ chat = "ready"
    /\ io = "idle"
    /\ toolsLeft = 0
    /\ question = "empty"
    /\ keypad = FALSE

PressKey ==
    /\ keypad' = ~keypad
    /\ UNCHANGED <<help, chat, io, toolsLeft, question>>

LoadHelp ==
    /\ help \in {"unloaded", "retry"}
    /\ help' = "loading"
    /\ UNCHANGED <<chat, io, toolsLeft, question, keypad>>

HelpStalls ==
    /\ help = "loading"
    /\ help' = "stalled"
    /\ UNCHANGED <<chat, io, toolsLeft, question, keypad>>

HelpResult ==
    /\ help = "loading"
    /\ help' \in {"open", "retry"}
    /\ UNCHANGED <<chat, io, toolsLeft, question, keypad>>

HelpTimeout ==
    /\ HelpDeadline
    /\ HelpBusy
    /\ help' = "retry"
    /\ UNCHANGED <<chat, io, toolsLeft, question, keypad>>

ToggleHelp ==
    /\ help \in {"open", "closed"}
    /\ help' = IF help = "open" THEN "closed" ELSE "open"
    /\ UNCHANGED <<chat, io, toolsLeft, question, keypad>>

Send ==
    /\ help = "open"
    /\ ~ChatBusy
    /\ chat' = "waiting"
    /\ io' = "upload"
    /\ toolsLeft' = ToolBudget
    /\ question' = "pending"
    /\ UNCHANGED <<help, keypad>>

StartModel ==
    /\ ChatBusy
    /\ io = "upload"
    /\ io' = "model"
    /\ UNCHANGED <<help, chat, toolsLeft, question, keypad>>

CallTool ==
    /\ ChatBusy
    /\ io = "model"
    /\ toolsLeft > 0
    /\ toolsLeft' = toolsLeft - 1
    /\ UNCHANGED <<help, chat, io, question, keypad>>

ReturnResponse ==
    /\ ChatBusy
    /\ io \in {"upload", "model"}
    /\ io' = "download"
    /\ UNCHANGED <<help, chat, toolsLeft, question, keypad>>

ChatStalls ==
    /\ ChatBusy
    /\ io \in {"upload", "model", "download"}
    /\ io' = "stalled"
    /\ UNCHANGED <<help, chat, toolsLeft, question, keypad>>

Finish(nextChat) ==
    /\ chat' = nextChat
    /\ io' = "idle"
    /\ toolsLeft' = 0
    /\ question' = IF nextChat = "retry" THEN "restored" ELSE "empty"
    /\ UNCHANGED <<help, keypad>>

ChatResult ==
    /\ ChatBusy
    /\ io = "download"
    /\ \E outcome \in {"ready", "retry"} : Finish(outcome)

ChatTimeout ==
    /\ ChatDeadline
    /\ ChatBusy
    /\ Finish("retry")

Next ==
    \/ PressKey
    \/ LoadHelp \/ HelpStalls \/ HelpResult \/ HelpTimeout \/ ToggleHelp
    \/ Send \/ StartModel \/ CallTool \/ ReturnResponse \/ ChatStalls
    \/ ChatResult \/ ChatTimeout

(* A running event loop eventually handles an expired deadline. No fairness
   assumption forces the network, OpenAI, or the user to do anything. *)
Spec == Init /\ [][Next]_vars /\ WF_vars(HelpTimeout) /\ WF_vars(ChatTimeout)

TypeOK ==
    /\ help \in {"unloaded", "loading", "stalled", "retry", "open", "closed"}
    /\ chat \in {"ready", "waiting", "retry"}
    /\ io \in {"idle", "upload", "model", "download", "stalled"}
    /\ toolsLeft \in 0..ToolBudget
    /\ question \in {"empty", "pending", "restored"}
    /\ keypad \in BOOLEAN

QuestionState ==
    /\ ChatBusy <=> (question = "pending")
    /\ ChatBusy <=> (io # "idle")
    /\ (chat = "retry") <=> (question = "restored")

KeypadAvailable == ENABLED PressKey
HelpRecovers == HelpBusy ~> ~HelpBusy
ChatRecovers == ChatBusy ~> ~ChatBusy

=============================================================================
