# ADR-015 — Answers grounded in the library

Status: Accepted · 2026-12-03 · Amends ADR-010 · Packages: `@opcb/ipc-contract` (`command-center.ts`:
`LibraryAskRequest`, `LibraryAskAnswer`, `readLibraryAskRequest`; channel `library.ask`), `@opcb/runtime`
(`support/library-ask.ts`, `LocalServices.generate`, `ReferenceSearch.page`)

## Context

OP-CB carries an offline library (ZIM books, emergency reference PDFs) and can reach the operator's own
local model runner (Ollama on loopback). Until now the only model call was the inference test
(`ai.test`): one prompt, nothing of OP-CB's data in it, the answer labelled the model's own
(`grounded: false`). ADR-010 reserved a seam for language models and kept them away from the world
model.

An operator with a drive full of books, no internet and a question ("how do I make water safe to
drink?") wants an answer from those books, not from a model's memory — and a way to check it.

## Decision

- **One new request channel, `library.ask`** (additive): `{ question (1–500 characters), model }` →
  `LibraryAskAnswer`. The renderer shows it as **Ask the library** in Command Center → Knowledge.
- **The library first, the model second.** The runtime searches the ZIM books by title
  (`ZimLibrary.find` with the start of each article as text) and the downloaded references by their
  words (`ReferenceSearch`). At most five book pages and three reference pages, each cut to 1,500
  characters, numbered, are the only material put in front of the model, with an instruction to answer
  from them alone, to cite them as `[n]`, and to say so when they do not cover the question.
- **No pages, no model.** When nothing in the library matches, the model is not called and the answer
  says so. It never falls back to the model's own knowledge.
- **The pages travel with the answer.** `sources` lists every page given to the model (book and key,
  or reference and page), so each can be opened in the reader and checked. `grounded` is true only for
  an answer made from pages.
- **Local only.** The model is the operator's Ollama on `127.0.0.1` (`LocalServices.generate`, the same
  loopback rule as every local service). Nothing is sent anywhere else; the question itself is not
  logged (the log records the model, the outcome, the number of pages and the time).
- **ADR-010 still holds for the world model.** A library answer is prose for the operator. It creates
  no observations, decides no identity and changes nothing in the world model.

## Consequences

- Title search decides which book pages are found: a question whose words match no article title
  finds only references. A full-text index over the books would find more; it is not part of this
  decision.
- A reasoning model's `<think>` block is removed from the text shown.
- The browser demo and demo mode answer `library.ask` with "asks no model" and contact nothing.
