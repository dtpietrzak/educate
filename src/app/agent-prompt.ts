// The instructions someone hands a coding agent to build a storage plug-in.
// The contract is read from the source, so the prompt can't drift from the code.
import contract from "./backends/types.ts?raw";

export function agentPrompt(wanted: string): string {
  return `Add a storage plug-in to Educate, an open-source homeschool app (TypeScript + Vite, no framework).

What I want to use: ${wanted.trim() || "(not decided yet: ask me what I already have, then suggest the simplest option)"}

Get the code: if the current folder isn't already the project, clone https://github.com/dtpietrzak/educate
If there is no src/app/backends folder, stop and tell me: this copy is too old.

Read first: docs/08-storage-plugins.md, src/app/backends/ (firebase.ts is the synced example,
device.ts the local one), src/app/sync.ts and src/app/auth.ts.

The contract (src/app/backends/types.ts):

\`\`\`ts
${contract.trim()}
\`\`\`

Do this:
1. Ask me any choices you can't work out yourself, before writing code.
2. Write src/app/backends/<name>.ts and add it to the list in src/app/backends/index.ts.
   Prefer plain fetch over an SDK. Don't change the data formats or the sync code.
3. Give it a \`setup\` with numbered steps in plain language for a parent, plus any database schema
   and access rules as the copyable snippet.
4. Add a test to test/app.test.ts with a fake server: two devices share an account, both make
   changes, both end up the same, and unlocking works offline.
5. Run: npm run typecheck && npm test && npm run build
6. Tell me exactly what I have to do myself, and what you could not test against the real service.

Rules:
- This is data about children. The server must only let a signed-in teacher reach their own documents.
- Never put an admin or service key in the app, and never commit any key or password.
- Keys are [A-Za-z0-9_-] with the prefixes kid-, cur- and gone-. A curriculum can be a few hundred KB.
- Ask me before creating accounts or paid resources, deploying, or pushing code.`;
}
