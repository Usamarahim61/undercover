# Status

The pilot is in progress.

- `backend/`: FastAPI and SQLite load the queue, customers, policies, plans,
  handlers, company settings and policy wording from `data/`. The API exposes
  the queue and full claim context, activity history, decisions, handler
  sign-off and simulated payments. The $1,000 sign-off gate is enforced by the
  backend. The evaluation folder is not loaded.
- `agent/`: LangChain's `create_agent` uses OpenRouter and backend API tools to
  read a claim, record activity and decisions, and request simulated payment.
  Instructions are served read only by the backend. Run `uv run -m agent` to
  work waiting claims in queue order, or `uv run -m agent CLM-1001` for one
  claim. Both commands need `OPENROUTER_API_KEY` in `.env`.
- `dashboard/`: the starter backend-health page remains in place while the
  handler views are built.
- `e2e/`: the starter backend-health browser test remains in place.

Run the backend and dashboard together with `npm run dev`. Run the checks with
`npm run check`.
