# FastYoke SDKs

Client packages for [FastYoke](https://www.fastyoke.io), mirrored from the
FastYoke monorepo on every release. Contributions are welcome as issues;
code changes are made upstream and arrive here with the next sync, so a pull
request against this repo is overwritten by it.

| Package | Folder | What it is |
|---|---|---|
| [`@fastyoke/sdk`](https://www.npmjs.com/package/@fastyoke/sdk) | [`sdk/`](./sdk) | Public SDK for FastYoke extensions — typed API clients, React primitives, and the extension loader contract. |
| [`@fastyoke/sdk-core`](https://www.npmjs.com/package/@fastyoke/sdk-core) | [`sdk-core/`](./sdk-core) | Framework-agnostic wire layer for FastYoke — REST clients, realtime WebSocket client, shared TypeScript types. Consumed by @fastyoke/sdk (React), @fastyoke/sdk-vue, and any future binding. |
| [`@fastyoke/next`](https://www.npmjs.com/package/@fastyoke/next) | [`sdk-next/`](./sdk-next) | Next.js server-side ergonomics for FastYoke — env-aware client + webhook handler. Sister package to @fastyoke/sdk. |
| [`@fastyoke/sdk-vue`](https://www.npmjs.com/package/@fastyoke/sdk-vue) | [`sdk-vue/`](./sdk-vue) | Vue 3 bindings for FastYoke — 7 components + 4 composables wrapping @fastyoke/sdk-core. Preview release; API may change before 1.0. |
| [`fastyoke`](https://www.npmjs.com/package/fastyoke) | [`local-runtime/`](./local-runtime) | Local FastYoke runtime — a Node sidecar that serves the tenant API surface against an on-disk SQLite database. |

## Building from source

An npm-workspaces repo. Node 20+ and npm 11:

```bash
npm install
npm run build
```

`examples/hello-fastyoke` is a reference extension built against
`@fastyoke/sdk`.

## License

MIT. See [`LICENSE`](./LICENSE).
