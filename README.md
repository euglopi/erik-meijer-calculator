# WebAssembly Calculator

A browser calculator with keyboard shortcuts and optional help chat. The
browser and server share the WebAssembly keypad logic. The server also exposes
calculator tools through MCP.

## Run locally

With Node.js 24, run:

```sh
npm ci
npm run dev
```

Open [the local calculator](http://127.0.0.1:4387/). To enable help chat, put
`OPENAI_API_KEY` in an untracked `.env.local` file. After building with
`npm run build`, start the preview with
`node --env-file=.env.local scripts/preview.mjs`.

## Verification

[Proof and model-checking instructions](proof/README.md) cover the Lean proof
against the built keypad and the TLA+ model of help loading, chat, and retry.
