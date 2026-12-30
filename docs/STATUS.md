# Status

The pilot is in progress.

- `backend/`: FastAPI and SQLite load the queue, customers, policies, plans,
  handlers, company settings and policy wording from `data/`. The API exposes
  the queue and full claim context, activity history, decisions, handler
  sign-off and simulated payments. The $1,000 sign-off gate is enforced by the
  backend. The evaluation folder is not loaded.
- `agent/`: the original health-check agent remains in place while the claim
  workflow is built.
- `dashboard/`: the starter backend-health page remains in place while the
  handler views are built.
- `e2e/`: the starter backend-health browser test remains in place.

Run the backend and dashboard together with `npm run dev`. Run the checks with
`npm run check`.
