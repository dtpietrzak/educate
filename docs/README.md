# Design notes

## Why

Educate is a free, open-source project offered to the world, not a business. The aim is to give
children and families more freedom over their own education, at a time when LLMs and agents are
likely to change how people learn. These notes are one attempt to think that through.

## Status

**Proposed.** Except for storage plug-ins and the one-file-per-subject [built-in curriculum](https://github.com/dtpietrzak/educate/blob/master/curriculum/README.md), none of this is built. The current app does not follow it, and there is no
requirement to stay compatible with the current app's data.

| File | Covers |
|---|---|
| [01-content-model.md](01-content-model.md) | Skills, courses, lessons, blocks, editing and sharing |
| [02-records-and-proof.md](02-records-and-proof.md) | Attempts, grades, signatures and trust |
| [03-ai.md](03-ai.md) | The assistant, student access and grading |
| [04-servers-and-roadmap.md](04-servers-and-roadmap.md) | Self-hosted servers and build order |
| [05-licensing.md](05-licensing.md) | What the licenses mean |
| [06-example.md](06-example.md) | One lesson from start to credential |
| [07-still-to-design.md](07-still-to-design.md) | What isn't designed yet |
| [08-storage-plugins.md](08-storage-plugins.md) | Saving to something else (built) |
| [schema.ts](schema.ts) | The types |

## Goals

A free, open-source framework for a school's curriculum that is extensible, shareable, editable,
savable and provable. It works fully on one device with no account and no server. Schools and
teachers may add a server they host or rent.

## First principle: the teacher and student decide

The student's education comes before everything else. No school, author, server or central body gets
to say what a student must learn. Nobody yet knows which knowledge will matter as AI changes the
world, so the system has to stay agile and malleable.

- A teacher can change anything, at any time: content, questions, grading, completion rules, order,
  skills and prerequisites. No author's permission, no locked fields.
- Prerequisites and completion rules are advice the teacher can overrule. A teacher can skip ahead,
  or declare something learned.
- Editing is never a chore. You change the thing in front of you; the app keeps your version.
- History stays honest. Changes apply from now on, and records still show what was actually done.
- Trust is the reader's choice. Teacher and student decide what is learned; whoever reads a record
  decides what it is worth to them.

A design that conflicts with this is wrong.

## Roles

| Role | Meaning |
|---|---|
| **Student** | The person learning |
| **Teacher** | Whoever guides that student: a parent, tutor, classroom teacher, or the student |

These are roles, not kinds of account. One person can teach some and study elsewhere, and someone
learning on their own holds both.

## Invariants

Changing one of these later is expensive, mostly because it breaks server validation.

1. **Published documents and records never change.** New version, new record.
2. **Hash what was stored.** Never normalize, migrate or re-serialize a document and then hash it.
   Older spec versions are converted in memory when read.
3. **Preserve what you don't understand.** Unknown fields and block types survive every load,
   save and export.
4. **Curriculum is data.** No scripts, expressions, regular expressions or raw HTML.
5. **Answer keys are separate documents**, so a server can withhold them.
6. **Store evidence, not just verdicts.** Keep enough to grade an attempt again.
7. **Trust is computed by the verifier**, never declared by the data.
8. **Proofs are detached**, so more signatures can be added without changing a record.
9. **The rules engine is pure**: no DOM, storage, network, clock or LLM. The browser and a server
   run the same code.
10. **Every definition and record works offline.** A server adds trust and sync, nothing else.

## Decisions

| Decided | Choice |
|---|---|
| Cost | Free and open source; no free central validation service |
| First release | Local-only storage and proof |
| Later | Optional self-hosted or rented server |
| AI | Available throughout the app, always optional |
| Student AI access | Set by the teacher, per use and as finely as one question |
| Curriculum | Data only, no executable content |
| Code license | MIT, including the server |
| Curriculum license | CC BY 4.0 by default; each document may choose another |
| Agent grading | Set on each question: `agentGrading.needsHumanApproval` |
| Skills vs content | Separate: a skill graph, and a content tree that points at it (open to revision) |

## Open questions

See [07-still-to-design.md](07-still-to-design.md).
