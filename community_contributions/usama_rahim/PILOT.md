# UnderCover pilot

I built the Week 1 Day 3 pilot from the product brief. The result is a working
claims workflow with a FastAPI and SQLite backend, a React handler dashboard,
and a command-line claim decision agent.

## What I built

- Loaded the documented business data into SQLite and exposed the claim queue
  and full claim context through the backend API.
- Added claim activity and decisions, with the backend enforcing handler
  sign-off before a payout over $1,000. Payments are simulated.
- Built an agent that reads claim and policy context through backend tools,
  records its work, and can approve, decline, or refer a claim.
- Added the dashboard workflow for selecting claims, starting an agent run,
  following activity and results, and signing off an eligible payout.
- Kept the read-only agent instructions and evaluation data outside product
  flows.

## Takeaways

Keeping claim state and payout rules in the backend gave the dashboard and
agent one source of truth. The agent can propose and explain a decision, while
the API remains responsible for enforcing the payout boundary. Stub-model
integration tests and browser tests made it possible to check the workflow
without spending tokens or calling a real payment service.

## Checks

`npm run check` passed: Python formatting, lint, type checking and 18 backend
tests; TypeScript formatting, lint, type checking and 5 dashboard tests; and 5
Playwright end-to-end tests. Python coverage was 86.16% and dashboard statement
coverage was 80.76%.

## Repository

[UnderCover pilot branch](https://github.com/Usamarahim61/undercover/tree/week1day3-Usama)
