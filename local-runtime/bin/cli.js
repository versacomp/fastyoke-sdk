#!/usr/bin/env node
/**
 * Published binary entry for `npx fastyoke`. Forwards to the
 * compiled dispatcher in dist/.
 *
 * Keeping this file plain JS (not TS) avoids needing a runtime
 * TS loader for end users — `npm i fastyoke` installs
 * the pre-compiled `dist/` already.
 *
 * Source: src/runtime/cli/index.ts
 */
import('../dist/runtime/cli/index.js')
  .then(({ main }) => main())
  .catch((err) => {
    // Top-level error surface — the dispatcher catches typed
    // errors and exits cleanly; anything reaching here is an
    // unexpected throw. Print the stack so the user has
    // something to file a bug report with.
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
