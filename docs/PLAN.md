# Pilot plan

Build the claims pilot in six phases. The backend is the source of truth for claim state and payment approval; the agent uses only backend API operations; the dashboard presents the queue and claim work to handlers.

## Phase 1: Load the business data and expose claims

Create the SQLite schema and startup loading for the queue, policies, customers, plans, handlers and policy wording described by `data/README.md`. Keep `data/evals/` outside the backend's runtime data path. Add API operations for listing claims and retrieving one claim with the information the agent and handler need. Keep the existing health operation.

- [x] `uv run -m pytest -q` passes, including backend tests for seed loading, queue order, claim detail and missing claim behavior.
- [x] `npm run check:python` passes, including Ruff, Pyright and the full pytest suite.
- [x] API tests confirm the health route, the 25-claim queue and claim detail with its story, items, supporting documents, customer history, policy, plan and policy wording.
- [x] The backend seeds only the six documented business JSON files and policy wording; no operation reads from `data/evals/`.

## Phase 2: Record decisions and enforce payment sign-off

Add decision state and activity records to SQLite, including waiting, in progress, waiting for sign-off and decided. Add operations to start work, record an approve/decline/refer decision with a concise explanation and policy section, and pay an approved claim. Require the payment amount as a separate operation input. Enforce the $1,000 sign-off rule in the backend so a payment over the limit cannot proceed until a handler signs off.

- [x] `uv run -m pytest -q` passes with tests for each state transition, decision persistence, payment at or below $1,000, payment above $1,000 before sign-off being blocked, and payment after sign-off succeeding.
- [x] `npm run check:python` passes, including Ruff, Pyright and the full pytest suite.
- [x] API tests show an unworked claim starts as waiting, work moves it to in progress, an approved payout above $1,000 waits for sign-off, payment is blocked until sign-off, and a claim becomes decided after the handler approves it.

## Phase 3: Build the claim decision agent

Replace the health-only tool with backend API tools for reading a claim and its policy context, recording activity and decisions, and requesting payment. Give the agent the policy wording and clear instructions to decide only from the provided claim and wording, calculate covered payouts, cite the relevant policy section, and refer when the wording does not support a confident decision. Keep `run(claim_id, thread_id)` as the entry point and use the configured model selection from `TECH_STACK.md`.

- [x] Stub-model integration tests cover approve, decline, refer, explanations and policy citations, payout recording, and the sign-off boundary.
- [x] `npm run check:python` passes, including Ruff, Pyright and the full pytest suite.
- [x] Agent tools expose only claim, activity, decision and simulated payment API operations; tests confirm claim context excludes evaluation data and the claims manual.
- [x] An integration run on a development queue claim records a decision and visible step-by-step activity through the backend API without reading `data/evals/`.

## Phase 4: Build the handler dashboard

Replace the health page with the claims queue and claim detail views. Show each claim's state, the full claim and policy context, the agent's decision and reasons, and a live or refreshed step-by-step activity feed while work runs. Add a read-only view of the agent instructions and a handler sign-off action for payouts over $1,000. Apply the UnderCover brand palette, typography and surfaces.

- [x] Dashboard unit tests pass for queue states, claim details, activity updates, instruction display and sign-off controls.
- [x] `npm run check:ts` passes from the repository root.
- [x] Playwright browser tests verify the four queue states, claim context and supporting documents, keyboard-operable queue selection, and the read-only instruction view.
- [x] Playwright browser tests verify a payout over $1,000 requires sign-off, then records only a simulated payment after sign-off.

## Phase 5: Connect the complete pilot workflow

Wire the dashboard to the backend and agent so a handler can select a claim, watch its work, review the result, sign off a high payout and see the final state. Handle loading and operation errors in the interface. Keep the agent's customer-facing messaging and real payment integrations out of the pilot.

- [x] `npm run dev` starts the backend and dashboard successfully on Windows; `/api/health` returns `{"status":"ok"}` and the Vite page responds with HTTP 200.
- [x] Playwright end-to-end tests pass for opening the queue, running one claim, viewing activity and decision details, and completing or blocking sign-off as appropriate.
- [x] Playwright verifies a claim requiring sign-off cannot be marked paid before sign-off and can be completed after sign-off.
- [x] Playwright verifies the agent instructions page is read only and that no customer messaging or real payment action is offered.

## Phase 6: Document and run the pilot checks

Update `docs/STATUS.md` with the implemented capabilities, setup and run commands, and the commands for running the agent against the queue or one claim. Keep the existing course conventions and avoid exposing evaluation files in product flows.

- [ ] `npm run check` passes all configured Python, TypeScript and Playwright checks.
- [ ] `docs/STATUS.md` includes commands for starting the app, `uv run -m agent` to work the queue in order, and `uv run -m agent CLM-1001` to work one claim.
- [ ] The backend health endpoint and dashboard both respond from the running development app; product data paths exclude the held-out evaluation files.
