# Records and proof

## Four kinds of data

| Data | Changes? | Shared? |
|---|---|---|
| Definitions | Drafts only | Yes |
| Enrollment | Yes | No |
| Records: attempts, grades, attestations, credentials | Append only | When teacher and student choose |
| Proofs (signatures) | More can be added | With their record |

## Flow

1. An **attempt** names the exact lesson version and the hashes of the student's answers.
2. A **grade** judges one block: by answer key, by agent or by a person. A correction is a new grade
   that supersedes the old one.
3. The **rules engine** combines documents, attempts, grades and attestations.
4. A **credential** records the result and lists its evidence and rules version, so anyone with
   the evidence can recompute it.

## The teacher's say

- A teacher can approve, reject or replace any grade.
- A teacher can declare a skill, lesson or course complete, whatever its rules say and with or
  without attempts.
- A teacher can change rules at any time. Work waiting on the old rule is judged by the new one.
  Credentials already issued stay as they are.
- A credential says whether it came from the **rules** or was **declared**, and by whom. Both are
  legitimate; the reader weighs them.

A server or school signs only what it saw. If a teacher edits a lesson that a server verifies, the
edited version is theirs and carries their signature until that server chooses to accept it.

## Signing, from the first release

Each device creates an Ed25519 key and signs every record. Teachers may have their
own keys. Each device keeps its own hash chain, so offline devices merge without conflicts.

A lost key does not invalidate old signatures; the new device simply starts a new chain.
Choosing how keys are backed up and how a verifier learns that a key belongs to a person is still
to be designed.

## What local proof shows

| It can show | It cannot show |
|---|---|
| A record was not changed after signing by someone without the key | That the key holder didn't rewrite their own history |
| Which lesson version was attempted | When it really happened |
| Which key signed it | Who was at the keyboard |
| | That the answers weren't looked up in a local answer key |

The app should say this plainly and label local results as self-reported.

## Trust levels

The verifier works these out from the signatures and its own list of trusted keys:

- **unsigned**: imported or damaged
- **student**: signed by the student's device only
- **teacher**: also signed by a teacher the verifier trusts, using a key other than the student's
- **server**: accepted by a server the verifier trusts

## Not closing the door on server validation

- A server countersigns by appending a proof. The record and its hash stay the same.
- Lessons commit to their answer key by hash, so a server can hold the key and hand out only the
  lesson. A locally shared package includes the key.
- Attempts have a reserved `session` field for a server-issued challenge.
- Answers are stored, so a server can grade them again itself.
- A server can add a received-at time of its own; `claimedAt` stays a claim.
- Old local records can be countersigned, but that only shows they existed by that date. It does
  not turn them into verified work. Say so in the UI.

## Privacy

Many students are children. Records carry an opaque student id, no name or birthdate. Answers and
uploads are stored apart from records, referenced by salted hash, so they can be erased while the
chain stays intact. Anyone hosting a server for other people takes on legal duties for
children's data (for example COPPA and FERPA in the US); check these before renting hosting.
