import { expect, test, type Page } from "@playwright/test";

const queue = [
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

function detail(claimId: string, status: string, paid: boolean) {
  const highPayout = claimId === "CLM-1003";
  const claimDetails = highPayout
    ? {
        customer_id: "CUS-3003",
        claim_type: "baggage",
        summary: "Camera was stolen.",
        story: "My camera was stolen from my checked bag.",
        amount_claimed: 1300,
        item: { description: "Camera", category: "baggage", amount: 1300 },
        customer_name: "Riley Chen",
        policy_id: "POL-2003",
      }
    : {
        customer_id: "CUS-3001",
        claim_type: "trip_delay",
        summary: "Flight home canceled by the airline.",
        story: "My flight home was canceled because of a crew problem.",
        amount_claimed: 420,
        item: {
          description: "Airport hotel, one night",
          category: "accommodation",
          amount: 245,
        },
        customer_name: "Maya Patel",
        policy_id: "POL-2001",
      };
  return {
    claim_id: claimId,
    customer_id: claimDetails.customer_id,
    claim_type: claimDetails.claim_type,
    submitted_on: "2026-06-24",
    incident_date: "2026-06-18",
    incident_location: "Rome, Italy",
    summary: claimDetails.summary,
    story: claimDetails.story,
    amount_claimed: claimDetails.amount_claimed,
    items: [claimDetails.item],
    documents: [
      {
        name: "Carrier report",
        type: "carrier_report",
        content: "Carrier report confirms the incident details.",
      },
    ],
    status: paid ? "decided" : status,
    run_requested: claimId === "CLM-1001" && status === "in_progress",
    customer: {
      name: claimDetails.customer_name,
      previous_claims: [],
    },
    policy: {
      policy_id: claimDetails.policy_id,
      plan: "premium",
      purchased_on: "2026-04-22",
      travelers: [claimDetails.customer_name],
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
    decision: highPayout
      ? {
          action: "approve",
          payout: 1200,
          reason: "The covered loss is supported by the submitted documents.",
          policy_section: "Section 5: Baggage and Personal Effects",
        }
      : null,
    signed_off_by: paid ? "HND-01" : null,
    payment_status: paid ? "simulated" : "not_requested",
    payment_amount: paid ? 1200 : null,
    activities: [
      {
        message:
          claimId === "CLM-1001" && status === "in_progress"
            ? "Agent started working on the claim."
            : "Reviewed the claim documents.",
        created_at: "2026-06-25T12:00:00+00:00",
      },
    ],
  };
}

async function mockPilotApi(page: Page) {
  let signedOff = false;
  let paid = false;
  let runStarted = false;
  await page.route("**/api/claims", async (route) => {
    const claims = queue.map((claim) => {
      if (paid && claim.claim_id === "CLM-1003") {
        return { ...claim, status: "decided", run_requested: false };
      }
      if (runStarted && claim.claim_id === "CLM-1001") {
        return { ...claim, status: "in_progress", run_requested: true };
      }
      return claim;
    });
    await route.fulfill({ json: claims });
  });
  await page.route("**/api/handlers", async (route) => {
    await route.fulfill({
      json: [
        {
          handler_id: "HND-01",
          name: "Dana Whitfield",
          can_approve_over_limit: true,
        },
      ],
    });
  });
  await page.route("**/api/instructions", async (route) => {
    await route.fulfill({
      json: {
        instructions:
          "Review only the policy wording.\nNever edit these instructions.",
      },
    });
  });
  await page.route("**/api/claims/**", async (route) => {
    const url = new URL(route.request().url());
    const claimId = url.pathname.split("/")[3] ?? "CLM-1001";
    if (url.pathname.endsWith("/sign-off")) {
      signedOff = true;
      await route.fulfill({ json: { status: "decided" } });
      return;
    }
    if (url.pathname.endsWith("/run")) {
      runStarted = true;
      await route.fulfill({ status: 202, json: { status: "queued" } });
      return;
    }
    if (url.pathname.endsWith("/pay")) {
      expect(signedOff).toBe(true);
      paid = true;
      await route.fulfill({ json: { status: "simulated", amount: 1200 } });
      return;
    }
    let claimStatus = "waiting";
    if (claimId === "CLM-1003") claimStatus = "waiting_for_signoff";
    else if (runStarted && claimId === "CLM-1001") claimStatus = "in_progress";
    await route.fulfill({ json: detail(claimId, claimStatus, paid) });
  });
}

test.beforeEach(async ({ page }) => {
  await mockPilotApi(page);
});

test("shows queue states and full claim context", async ({ page }) => {
  await page.goto("/");
  const queuePanel = page.getByRole("complementary", { name: "Claims queue" });
  await expect(
    page.getByRole("heading", { name: "Claims queue" }),
  ).toBeVisible();
  await expect(queuePanel.getByText("Waiting", { exact: true })).toBeVisible();
  await expect(
    queuePanel.getByText("In progress", { exact: true }),
  ).toBeVisible();
  await expect(
    queuePanel.getByText("Waiting for sign-off", { exact: true }),
  ).toBeVisible();
  await expect(queuePanel.getByText("Decided", { exact: true })).toBeVisible();
  await expect(
    page.getByText("My flight home was canceled because of a crew problem."),
  ).toBeVisible();
  await expect(page.getByText("Carrier report", { exact: true })).toBeVisible();
});

test("lets a handler select a queue claim with the keyboard", async ({
  page,
}) => {
  await page.goto("/");
  const claim = page.getByRole("button", { name: /CLM-1002/ });
  await claim.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Claim CLM-1002")).toBeVisible();
});

test("starts an agent run and shows its activity", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Run agent" }).click();
  await expect(
    page.getByText("Agent started working on the claim."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /CLM-1001 In progress/ }),
  ).toBeVisible();
});

test("shows read-only agent instructions", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Agent instructions" }).click();
  await expect(page.getByLabel("Read-only agent instructions")).toContainText(
    "Never edit these instructions.",
  );
  await expect(page.getByRole("textbox")).toHaveCount(0);
});

test("blocks an over-limit payment until handler sign-off", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /CLM-1003/ }).click();
  await expect(
    page.getByText(/Payment stays blocked until a handler signs off/),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Sign off and record payment" })
    .click();
  await expect(
    page.getByText("Simulated payment recorded: $1,200.00"),
  ).toBeVisible();
  await expect(page.getByText("Signed off by HND-01.")).toBeVisible();
});
