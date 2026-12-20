# Recall Watch: Forge app

The Forge app itself. See the [main README](../README.md) for what it does and how to try it.

- `manifest.yml`: modules (global page, scheduled sync, queue consumer, Rovo agent and actions, Rovo MCP server), scopes
  and the one egress domain, `api.fda.gov`.
- `src/engine/`: the matcher and CSV parser. Plain JavaScript with no Forge imports, so the unit tests and the
  accuracy test run in Node.
- `src/backend/`: openFDA sync, Jira REST, Teamwork Graph, storage and the Rovo action handlers.
- `src/frontend/index.jsx`: the UI Kit page.

```
npm install
npm run lint
node --test test/*.test.mjs
forge deploy && forge install
```
