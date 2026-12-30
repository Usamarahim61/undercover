import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App";
import type { ClaimDetail, ClaimSummary, Handler } from "./types";

const handlers: Handler[] = [
  {
    handler_id: "HND-01",
    name: "Dana Whitfield",
    can_approve_over_limit: true,
  },
];

function detail(status: ClaimDetail["status"] = "waiting"): ClaimDetail {
  return {
    claim_id: "CLM-1001",
    customer_id: "CUS-3001",
    claim_type: "trip_delay",
    submitted_on: "2026-06-24",
    incident_date: "2026-06-18",
    incident_location: "Rome, Italy",
    summary: "Flight home canceled by the airline.",
    story: "My flight home was canceled because of a crew problem.",
    amount_claimed: 420,
    items: [
      { description: "Airport hotel", category: "accommodation", amount: 245 },
      { description: "Meals", category: "meals", amount: 95 },
      { description: "Taxis", category: "transport", amount: 80 },
    ],
    documents: [
      {
        name: "Airline cancellation notice",
        type: "carrier_report",
        content: "The flight was canceled because of crew availability.",
      },
    ],
    status,
    run_requested: false,
    customer: {
      name: "Maya Patel",
      previous_claims: [
        {
          claim_id: "CLM-0412",
          filed_on: "2024-08-19",
          summary: "Checked bag arrived late.",
          outcome: "approved",
          amount_paid: 140,
        },
      ],
    },
    policy: {
      policy_id: "POL-2001",
      plan: "premium",
      purchased_on: "2026-04-22",
      travelers: ["Maya Patel"],
      add_ons: [],
      trip: {
        destination: "Rome, Italy",
        departs_on: "2026-06-10",
        returns_on: "2026-06-18",
        trip_cost: 3100,
      },
    },
    plan: { name: "UnderCover Premium" },
    policy_wording: "## 3. Trip Delay\nWe pay reasonable extra costs.",
    decision:
      status === "waiting_for_signoff"
        ? {
            action: "approve",
            payout: 1200,
            reason: "The expenses are covered by the plan.",
            policy_section: "Section 3: Trip Delay",
          }
        : null,
    signed_off_by: null,
    payment_status: "not_requested",
    payment_amount: null,
    activities:
      status === "in_progress"
        ? [
            {
              message: "Reviewed the claim documents.",
              created_at: "2026-06-25T12:00:00+00:00",
            },
          ]
        : [],
  };
}

const queue: ClaimSummary[] = [
  {
    claim_id: "CLM-1001",
    customer_name: "Maya Patel",
    claim_type: "trip_delay",
    submitted_on: "2026-06-24",
    summary: "Flight home canceled by the airline.",
    amount_claimed: 420,
    status: "waiting",
    run_requested: false,
  },
  {
    claim_id: "CLM-1002",
    customer_name: "Jordan Lee",
    claim_type: "baggage_delay",
    submitted_on: "2026-06-25",
    summary: "Bag arrived late.",
    amount_claimed: 180,
    status: "in_progress",
    run_requested: false,
  },
  {
    claim_id: "CLM-1003",
    customer_name: "Riley Chen",
    claim_type: "baggage",
    submitted_on: "2026-06-26",
    summary: "Camera was stolen.",
    amount_claimed: 1300,
    status: "waiting_for_signoff",
    run_requested: false,
  },
  {
    claim_id: "CLM-1004",
    customer_name: "Sam Rivera",
    claim_type: "passport",
    submitted_on: "2026-06-27",
    summary: "Passport replacement costs.",
    amount_claimed: 240,
    status: "decided",
    run_requested: false,
  },
];

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function installFetchMock(options?: {
  claimStatus?: ClaimDetail["status"];
  afterPayment?: boolean;
  run?: boolean;
}) {
  const requests: { url: string; init: RequestInit | undefined }[] = [];
  const state = { signedOff: false, paid: false, runRequested: false };
  const fetchClaimResponse = () => {
    const claimStatus =
      options?.run && state.runRequested
        ? "in_progress"
        : (options?.claimStatus ?? "waiting");
    const claim = detail(claimStatus);
    claim.run_requested = state.runRequested;
    if (options?.run && state.runRequested) {
      claim.activities = [
        {
          message: "Agent started working on the claim.",
          created_at: "2026-06-25T12:00:00+00:00",
        },
      ];
    }
    if (state.paid && options?.afterPayment) {
      claim.status = "decided";
      claim.signed_off_by = state.signedOff ? "HND-01" : null;
      claim.payment_status = "simulated";
      claim.payment_amount = 1200;
    }
    return Response.json(claim);
  };
  const fetchQueueResponse = () =>
    Response.json(
      queue.map((item) => {
        if (
          options?.run &&
          state.runRequested &&
          item.claim_id === "CLM-1001"
        ) {
          return { ...item, status: "in_progress", run_requested: true };
        }
        return item;
      }),
    );
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = requestUrl(input);
    requests.push({ url, init });
    if (url === "/api/claims") return Promise.resolve(fetchQueueResponse());
    if (url === "/api/handlers")
      return Promise.resolve(Response.json(handlers));
    if (url === "/api/instructions")
      return Promise.resolve(
        Response.json({
          instructions:
            "Use the policy wording.\nNever edit these instructions.",
        }),
      );
    if (url.endsWith("/sign-off")) {
      state.signedOff = true;
      return Promise.resolve(Response.json({ status: "decided" }));
    }
    if (url.endsWith("/run")) {
      state.runRequested = true;
      return Promise.resolve(
        Response.json({ status: "queued" }, { status: 202 }),
      );
    }
    if (url.endsWith("/pay")) {
      state.paid = true;
      return Promise.resolve(
        Response.json({ status: "simulated", amount: 1200 }),
      );
    }
    if (url.startsWith("/api/claims/"))
      return Promise.resolve(fetchClaimResponse());
    return Promise.resolve(
      Response.json({ detail: "Not found" }, { status: 404 }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return requests;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows every claim queue state", async () => {
  installFetchMock();
  render(<App />);
  expect(await screen.findByText("Claims queue")).toBeDefined();
  expect(screen.getByText("Waiting")).toBeDefined();
  expect(screen.getByText("In progress")).toBeDefined();
  expect(screen.getByText("Waiting for sign-off")).toBeDefined();
  expect(screen.getByText("Decided")).toBeDefined();
});

it("shows full claim context, evidence, history and activity", async () => {
  installFetchMock({ claimStatus: "in_progress" });
  render(<App />);
  expect(await screen.findByText("What happened")).toBeDefined();
  expect(
    screen.getByText("My flight home was canceled because of a crew problem."),
  ).toBeDefined();
  expect(screen.getByText("CLM-0412")).toBeDefined();
  expect(screen.getByText("Airline cancellation notice")).toBeDefined();
  expect(screen.getByText("Reviewed the claim documents.")).toBeDefined();
  fireEvent.click(screen.getByText("Read policy wording"));
  expect(screen.getByText(/3\. Trip Delay/)).toBeDefined();
});

it("loads the read-only instructions view", async () => {
  const requests = installFetchMock();
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Agent instructions" }));
  const instructions = await screen.findByLabelText(
    "Read-only agent instructions",
  );
  expect(instructions.textContent).toContain("Never edit these instructions.");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(requests.some((request) => request.url === "/api/instructions")).toBe(
    true,
  );
});

it("starts an agent run and shows the activity feed", async () => {
  const requests = installFetchMock({ run: true });
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Run agent" }));
  expect(
    await screen.findByText("Agent started working on the claim."),
  ).toBeDefined();
  expect(requests.some((request) => request.url.endsWith("/run"))).toBe(true);
  expect(screen.getAllByText("In progress").length).toBeGreaterThan(0);
});

it("requires sign-off before recording the simulated high payout", async () => {
  const requests = installFetchMock({
    claimStatus: "waiting_for_signoff",
    afterPayment: true,
  });
  render(<App />);
  expect(
    await screen.findByText(/Payment stays blocked until a handler signs off/),
  ).toBeDefined();
  fireEvent.click(
    screen.getByRole("button", { name: "Sign off and record payment" }),
  );
  await waitFor(() => {
    expect(
      screen.getByText("Simulated payment recorded: $1,200.00"),
    ).toBeDefined();
  });
  expect(requests.some((request) => request.url.endsWith("/sign-off"))).toBe(
    true,
  );
  expect(requests.some((request) => request.url.endsWith("/pay"))).toBe(true);
});
