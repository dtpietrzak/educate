# Servers and roadmap

## Server (later)

One open-source server that a teacher or school can run, or rent. It can offer any of:

- sync and backup
- a package registry for sharing
- withheld answer keys and server-side grading
- countersigning records
- accounts for teachers and students

There is no central authority. A verifier chooses which server keys to trust, so a credential is
worth as much as its issuer's reputation. The app talks to servers through a provider interface;
local storage is one provider.

## Code layout

```
core/     types, block schemas, canonical JSON, hashing, signatures, rules engine (pure)
app/      forms, players, local storage, AI
server/   later; imports core
```

Keeping `core` pure from the start is what makes the server cheap to add.

## Build order

1. `core`: types, canonical JSON, hashing, package import and export. Test with fixed examples
   that must keep producing the same hashes forever.
2. Block registry with `text`, `video`, `choice`, `shortAnswer`, and generated edit forms.
3. Drafts, publishing and the course editor.
4. Student view, attempts, grades, rules engine.
5. Device keys, signing, credentials, verification.
6. The assistant: creating, answering, grading and the teacher's controls.
7. Server.

Signing is step 5, but record shapes, chains and detached proofs are fixed in step 1.

## Standards

Borrow ideas and offer exports; don't adopt any of these as the internal model: Open Badges 3.0
and W3C Verifiable Credentials (credentials), QTI (questions), xAPI (activity records), CASE
(skill frameworks). Export fidelity has not been checked against the specifications yet.

## Before building step 1

- Write one real course by hand in these shapes, including a graded quiz and a generated chapter,
  and fix what is awkward.
- Confirm Ed25519 support in the browsers you care about.
- Settle the open questions in [README.md](README.md).
