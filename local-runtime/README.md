# fastyoke

The FastYoke local runtime: a Node server that runs the FastYoke workflow
engine against a SQLite file on your disk. Define entities and state-machine
workflows in a JSON seed file, then drive them over the same REST and
WebSocket API the full engine serves. No account, no Docker, no API key, and
nothing leaves your machine.

```bash
npx fastyoke init     # scaffold .fastyoke/ in the current directory
npx fastyoke dev      # serve on http://127.0.0.1:8787
```

Node 18 or later.

## What it does

- **Workflows as data.** A workflow is a JSON list of states and transitions.
  A transition can carry a guard written in [JSONLogic](https://jsonlogic.com),
  evaluated against the record's data. No code is evaluated from strings.
- **A real transition engine.** A transition fires only from its `from`
  state, and only if its guard passes. A refused transition writes nothing.
  A transition that fires updates the job's state and appends an event-log row
  in one SQLite transaction, then broadcasts on the WebSocket.
- **Append-only history.** Every fired transition lands in the job's event
  log, along with a before/after audit row.
- **Admin override.** Admins can force a job to any known state with a
  mandatory reason. The override bypasses guards and is recorded in the event
  log with who did it and why.
- **Entities.** Create, read, update and delete records of any kind declared
  in the seed.
- **Public forms.** Serve a form by token, accept submissions, and optionally
  turn each submission into a record plus a workflow job.
- **Realtime.** A WebSocket feed of transitions, for live UIs.
- **Role-scoped auth.** Local tokens carry `admin`, `editor` or `viewer`
  roles, checked on every route.

## Quick start

```bash
mkdir my-app && cd my-app
npx fastyoke init
```

`init` writes `.fastyoke/`:

| File | What it is |
|---|---|
| `config.json` | Port and local settings. |
| `seed.json` | Your tenant, users, entity kinds, records, workflows, jobs and forms. Starts with a small example. |
| `auth.key` | The signing key for local tokens, generated on your machine. |
| `uploads/` | Local file storage. |

It also adds the runtime's local files to your `.gitignore`.

Edit `seed.json` to describe your app. This workflow lets a delivery be
dispatched only once it has a driver:

```json
{
  "entity_kinds": [
    { "name": "delivery", "schema": { "fields": [
      { "key": "ref", "type": "string" },
      { "key": "driver", "type": "string" }
    ] } }
  ],
  "entity_records": { "delivery": [
    { "id": "dl_1", "data_payload": { "ref": "DL-1", "driver": "Ana" } },
    { "id": "dl_2", "data_payload": { "ref": "DL-2", "driver": "" } }
  ] },
  "fsm_schemas": [
    { "id": "sch-delivery", "name": "delivery_flow", "entity_name": "delivery",
      "schema_json": {
        "initial_state": "pending",
        "transitions": [
          { "event": "dispatch", "from": "pending", "to": "out_for_delivery",
            "guard": { "!!": [{ "var": "driver" }] } },
          { "event": "deliver", "from": "out_for_delivery", "to": "delivered" }
        ]
      } }
  ],
  "jobs": [
    { "id": "job_1", "schema_id": "sch-delivery", "current_state": "pending", "context_record_id": "dl_1" },
    { "id": "job_2", "schema_id": "sch-delivery", "current_state": "pending", "context_record_id": "dl_2" }
  ]
}
```

Keep the `tenant` and `users` entries `init` wrote. The full seed shape is in
[`schemas/seed.schema.json`](./schemas/seed.schema.json), which ships with the
package.

Start the server. It writes a fresh admin token to `.fastyoke/token` each
time it starts. Tokens last 24 hours.

```bash
npx fastyoke dev
```

Fire events:

```bash
T=$(cat .fastyoke/token)
fire() {
  curl -s "localhost:8787/api/v1/tenant/jobs/$1/transition" \
    -H "authorization: Bearer $T" -H 'content-type: application/json' \
    -d "{\"tenant_id\":\"local\",\"event_type\":\"$2\"}" -w ' → %{http_code}\n'
}

fire job_2 dispatch   # no driver
# {"error":"guard rejected event 'dispatch'","code":"guard_failed"} → 422

fire job_1 dispatch
# {"id":"job_1",...,"current_state":"out_for_delivery",...} → 200

fire job_1 dispatch   # already dispatched
# {"error":"no transition for event 'dispatch' from state 'out_for_delivery'","code":"no_transition"} → 400
```

## Using it from a front end

The React SDK, [`@fastyoke/sdk`](https://www.npmjs.com/package/@fastyoke/sdk),
targets this runtime. `useEntities`, `useJobs` and `useTransitionJob` read and
drive the API above. Pass `{ realtime: true }` to `useJobs` to follow the
WebSocket feed.

Two things to know:

- **No CORS headers.** The runtime only listens on `127.0.0.1` and sends no
  CORS headers, so a browser app on another port should proxy `/api` to it.
  With Vite:

  ```ts
  // vite.config.ts
  export default defineConfig({
    plugins: [react()],
    server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
  });
  ```

- **React 18.** `@fastyoke/sdk` peer-depends on React 18. A new Vite app
  starts on React 19, so pin it:
  `npm i react@18 react-dom@18 @types/react@18 @types/react-dom@18 @fastyoke/sdk`.

Pass the token from `.fastyoke/token` to the app as an environment variable,
for example `VITE_FASTYOKE_TOKEN` in `.env.local`.

The [developer quick start](https://www.fastyoke.io/docs/developers/quickstart)
walks through a complete app.

## CLI

| Command | What it does |
|---|---|
| `fastyoke init` | Scaffold `.fastyoke/` in the current directory. |
| `fastyoke dev [--port <port>]` | Start the server (Ctrl-C to stop). Only one `dev` runs per project. |
| `fastyoke reset [-y]` | Delete the local database, uploads and token. Keeps the auth key and `seed.json`. |

Run `fastyoke <command> --help` for details.

### Changing the seed

While `dev` runs, it watches `seed.json` and applies **new** rows when you
save. Rows that already exist are left alone, so edits you make through the
API survive. To change something the seed already created, such as a
workflow's transitions, run `npx fastyoke reset -y` and start `dev` again.

## API

All routes need `authorization: Bearer <token>` except the public form
routes. The tenant is always `local`. Routes that take a body or query
string expect `tenant_id: "local"`.

| Method | Path | Role needed |
|---|---|---|
| `GET` | `/api/v1/tenant/entities/:kind` | any |
| `GET` | `/api/v1/tenant/entities/:kind/:id` | any |
| `POST` | `/api/v1/tenant/entities/:kind` | admin, editor |
| `PATCH` | `/api/v1/tenant/entities/:kind/:id` | admin, editor |
| `DELETE` | `/api/v1/tenant/entities/:kind/:id` | admin, editor |
| `GET` | `/api/v1/tenant/jobs` | any |
| `GET` | `/api/v1/tenant/jobs/:id` | any |
| `POST` | `/api/v1/tenant/jobs` | admin, editor |
| `POST` | `/api/v1/tenant/jobs/:id/transition` | admin, editor |
| `GET` | `/api/v1/tenant/jobs/:id/history` | any |
| `GET` | `/api/v1/tenant/jobs/:id/audit` | any |
| `POST` | `/api/v1/tenant/jobs/:id/cancel` | admin |
| `GET` | `/api/v1/public/forms/:token` | none |
| `POST` | `/api/v1/public/forms/:token/submit` | none |
| `GET` | `/api/v1/tenant/forms/:form_definition_id/submissions` | any |
| `GET` | `/api/v1/me/permissions` | any |
| `GET` (WebSocket) | `/api/v1/ws?token=<token>` | any |

Transition responses:

| Status | `code` | Meaning |
|---|---|---|
| 200 | | The transition fired. The body is the updated job. |
| 400 | `no_transition` | No transition for that event from the job's current state. |
| 422 | `guard_failed` | The guard refused. Nothing was written. |
| 422 | `guard_unsupported_local` | The guard needs the scripting tier, which only the full engine has. |

## The local runtime and the full engine

The local runtime is a subset of FastYoke. It covers the workflow engine,
entities, public forms, the event log and realtime updates, for one tenant.
The full engine adds PDF rendering, a sandboxed scripting tier, extensions,
e-signatures, marketplace apps and multi-tenancy. It runs self-hosted in
Docker or on FastYoke's managed cloud.

Both serve the same API routes, so an app built on the shared core moves
between them by changing its base URL. One difference to handle: listing
entities returns `{ rows, total }` here and `{ records, total, page,
page_size }` on the full engine.

See [run modes](https://www.fastyoke.io/docs/getting-started/run-modes) for
the full comparison.

## Security

- Every secret is generated by `init` on your machine and never leaves it.
  On POSIX, `.fastyoke/` is mode 0700, and the auth key and token are 0600.
- The server listens on `127.0.0.1` only.
- Local tokens carry `iss: fastyoke-local` and `tenant_id: local`, so they
  aren't valid against a hosted FastYoke instance.

## License

MIT. See [`LICENSE`](./LICENSE).
