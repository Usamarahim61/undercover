# Status

The pilot is complete.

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
- `dashboard/`: a branded claims queue and claim detail view show customer
  history, policy wording, items, evidence, decision and activity. Handlers can
  start an agent run and follow its refreshed activity and decision. The
  instructions are read only. An eligible handler can sign off a high payout
  and record its simulated payment.
- `e2e/`: Playwright covers queue states, claim context, instructions and the
  high-payout sign-off flow with a stubbed API.

Run the backend and dashboard together with `npm run dev`. Run the checks with
`npm run check`.
