# Example: a lesson on slopes

Ids and hashes are shortened.

## What the author makes

A skill, `find-slope`: "Find the slope of a line through two points."

A lesson, "Intro to slopes", which teaches and assesses that skill:

| Block | Type | Points |
|---|---|---|
| A YouTube video | `video` | 0 |
| "What is the slope from (0,0) to (2,4)?" | `shortAnswer` | 2 |
| "In your own words, what does a negative slope mean?" | `openResponse` | 3 |
| "Measure the slope of a ramp or staircase at home." | `offlineTask` | 0 |

Its completion rule: every required block, at least 80%, and a teacher's sign-off.

The answer to the second block goes in a separate answer key. The lesson holds only the key's hash.

The written question has `agentGrading: { needsHumanApproval: true }`.

The lesson sits in the chapter "Slopes", in the course "Algebra", subject "Math".

## What happens when a student does it

1. The student's device records a signed **attempt**: the lesson's hash and a hash of each answer.
2. The answer key **grades** the short answer: 2 of 2.
3. An agent suggests 3 of 3 for the written answer. The teacher approves it.
4. The teacher looks at the ramp measurement and signs an **attestation**.
5. The rules engine finds the rule satisfied and issues a **credential** for `find-slope`, listing
   the records above as evidence.

Anyone given the lesson and these records can check the signatures and recompute the result. Since
the teacher signed, a verifier who trusts that teacher's key rates it **teacher**.

## When the teacher changes it

This teacher wants the agent's grade to count without checking it. They switch off approval on that
question. The app saves their own version of the lesson, with no copying step, and the student is now
on it. Or the teacher skips all this and declares `find-slope` learned because they watched the
student use it while building a shed. The credential says **declared**.

## When the author changes it

The author fixes a typo and publishes again, which gives a new hash. The student's credential
still points at the version they took.
