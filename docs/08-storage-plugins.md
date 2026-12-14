# Add your own storage

Educate doesn't care where your data lives. Two options are built in, **This device only** and
**Your Firebase**, and you can add others: Supabase, PocketBase, your own server, a home NAS.

Unlike most of these notes, this page describes something that is built.

## What a storage plug-in is

One file in `src/app/backends/` that answers two questions:

1. **Who is the teacher?** Create an account, sign in, check the password, reset it.
2. **Where do the documents go?** Optional. Just two operations:

| Operation | Does |
|---|---|
| `list()` | Returns every stored document for the signed-in teacher, as `{ key, json }` |
| `put(key, json)` | Saves one document, replacing any with the same key |

Leave the second out and the data stays on the device.

A plug-in can also offer `sharing`, so teachers with their own sign-ins use one set of documents
(`firebase.ts` does). It is optional.

The app supplies everything else: the setup and sign-in screens (built from what your plug-in
declares), a local copy that works offline, and merging between devices.

The exact contract is in [the types](storage-types.ts).

## What you don't have to do

- **Understand the data.** Store the string under the key and give it back unchanged.
- **Merge or resolve conflicts.** The app reads everything, merges, and writes back what differs.
- **Delete anything.** A deletion is stored as one more document.

## What you must get right

- **Privacy.** A signed-in teacher can read and write their own documents and nobody else's.
  Enforce this on the server. This is data about children.
- **No secrets in the app.** Anything shipped to the browser is public. Use keys meant to be
  public, never an admin or service key.
- **Offline unlock.** `verify` must work without a connection, so a teacher can leave a child's
  screen anywhere. Keep a salted password hash on the device, as the Firebase plug-in does.
- **A stable account id**, such as `supabase:<user id>`. It stops two accounts' data mixing.
- **Browser access.** The server must use https and allow requests from the app's address (CORS).
- **Readable errors.** Throw an `Error` whose message a parent can act on.

## Adding one

1. Write `src/app/backends/<name>.ts` exporting a function that returns a `Backend`.
   Copy `firebase.ts` for a synced store, or `device.ts` for a local one.
2. Add it to the list in `src/app/backends/index.ts`.
3. Add a test in `test/app.test.ts` with a fake server, like the Firebase one: two devices share
   an account, both make changes, and both end up the same.
4. Run `npm run typecheck && npm test && npm run build`.

## Let an AI agent do it

In the app, choose **Add your own storage**, say what you want to use, and copy the prompt into a
coding agent. Read what it builds, especially the access rules, before trusting it with your
family's data.
