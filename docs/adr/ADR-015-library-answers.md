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

## Amendment — 0.7.7 (2026-12-05): finding the pages

On the drive with 91 books, 0.7.6 answered “How do I make water safe to drink?” from the articles
titled “Make” and “Safe”: the whole question went to the title search and the shortest titles won.
From 0.7.7 the runtime finds pages with `ZimLibrary.passages` (support/library-passages.ts):

- The question is cut to its subject words (“water”, “safe”, “drink”); titles are looked up by all of
  them, each pair and each word (and “drinking water”), practical books first, for at most 40 s.
- The likeliest pages are read, and so are all the pages of a small practical book (under 20,000
  entries: Hesperian's guides, the drive guide), whose chapter titles do not name everything in them.
- Each page is scored by the subject words its text holds, a word weighing more the fewer pages hold
  it; disambiguation pages are left out, as is any page scoring under 60 % of the best, and at most
  three pages come from one book.
- The model gets the stretch of each page where those words are, not only its first lines.

The channel, the request, the answer and every rule above are unchanged.

## Amendment — 0.7.10 (2026-12-09): books on a drive plugged in

The installed app's library is its own folder, so a drive carrying a portable OP-CB with its books
(`OP-CB\OP-CB-data\library` at the top of the drive) went unseen unless the drive's own app was
started. From 0.7.10 `ZimLibrary` also reads the ZIM files of such folders
(support/other-libraries.ts): on Windows drive letters D: to Z:, on Linux the folders under
`/media/<user>`, `/run/media/<user>`, `/media` and `/mnt`, on macOS `/Volumes` — only that one path
on each, each drive given 1.5 s to answer, at most eight. They are read only: nothing is written
there, downloads still go to the app's own folder. Its own books come first and a book (by file
id) is listed once. A drive that is gone takes its books with it at the next look. `LibraryShelf`
gains `otherFolders` (additive). Books found there are searched and used for answers like any
other; the drive's emergency-reference PDFs are not.
