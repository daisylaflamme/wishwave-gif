import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { MESSAGE, mockEverything, PORTRAIT, ROOT } from "./support/backend";

// WCAG 2.0–2.2 A/AA checks with axe on every page and every dialog the web app can
// open. Serious and critical violations fail the test; the full results (incl.
// moderate/minor) are saved to test-results/axe/<name>.json for review.
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

async function expectAccessible(page: Page, name: string, include?: string) {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (include) builder = builder.include(include);
  const results = await builder.analyze();
  const dir = path.join(ROOT, "test-results", "axe");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(results.violations, null, 2));
  const blocking = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.impact} ${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(blocking, `axe serious/critical violations on ${name}`).toEqual([]);
}

/** Open a dialog from the keyboard, check focus moves in, axe it, Escape closes, focus returns. */
async function checkDialog(page: Page, trigger: Locator, dialogName: string | RegExp, axeName: string) {
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: dialogName });
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => dialog.evaluate((d) => d.contains(document.activeElement)), { message: "focus moves into the dialog" })
    .toBe(true);
  await expectAccessible(page, axeName);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger, "focus returns to the button that opened the dialog").toBeFocused();
}

const waitForApp = (page: Page) => expect(page.getByRole("heading", { level: 1 })).toBeVisible();

test.describe("accessibility (axe, WCAG 2.2 AA)", () => {
  test("home, signed out", async ({ page }) => {
    await mockEverything(page, { credits: 0, signedIn: false });
    await page.goto("/");
    await waitForApp(page);
    await expectAccessible(page, "home-signed-out");
  });

  test("home, signed in", async ({ page }) => {
    await mockEverything(page, { credits: 5, history: true });
    await page.goto("/");
    await expect(page.getByText("5 credits left", { exact: true })).toBeVisible();
    await expect(page.getByText("Recent Greetings")).toBeVisible();
    await expectAccessible(page, "home-signed-in");
  });

  test("result screen", async ({ page }) => {
    await mockEverything(page, { credits: 5, history: true });
    await page.goto("/");
    await page.getByText(MESSAGE).click();
    // Generous wait: under full-suite load the mocked render + video load can be slow.
    await expect(page.getByTestId("result-video")).toHaveAttribute("data-final", "true", { timeout: 45_000 });
    await expect(page.getByRole("heading", { name: "Share your animation" })).toBeVisible({ timeout: 45_000 });
    await expectAccessible(page, "result");
  });

  for (const [name, url, ready] of [
    ["auth", "/auth", "Sign in"],
    ["legal", "/legal", "Music credits"],
    ["payment-cancel", "/payment-cancel", null],
    ["not-found", "/this-page-does-not-exist", null],
  ] as const) {
    test(`${name} page`, async ({ page }) => {
      await mockEverything(page, { credits: 5, signedIn: name !== "auth" });
      await page.goto(url);
      await waitForApp(page);
      if (ready) await expect(page.getByText(ready).first()).toBeVisible();
      await expectAccessible(page, name);
    });
  }

  test("payment-success page", async ({ page }) => {
    // The buyer already has credits and an older purchase: neither may count as this one.
    const purchases: Record<string, unknown>[] = [{ id: "old", stripe_session_id: "cs_old" }];
    await mockEverything(page, { credits: 5, purchases });
    await page.goto("/payment-success?session_id=cs_test_mock");
    await waitForApp(page);
    await expect(page.getByText("A receipt from Stripe is emailed to e2e@example.com.")).toBeVisible();
    await expect(page.getByText(/your credits are being added/)).toBeVisible();
    await page.waitForTimeout(2500); // past the second check
    await expect(page.getByRole("heading", { name: "Your credits are ready" })).toHaveCount(0);

    purchases.push({ id: "new", stripe_session_id: "cs_test_mock" }); // the webhook lands
    await expect(page.getByText(/You now have 5 credits/)).toBeVisible();
    await expect(page.getByText("A receipt from Stripe is emailed to e2e@example.com.")).toBeVisible();
    await expectAccessible(page, "payment-success");
  });

  test("payment-history page", async ({ page }) => {
    await mockEverything(page, {
      credits: 5,
      purchases: [
        { id: "p1", package_name: "Starter", credits_added: 5, amount_cents: 499, currency: "usd", status: "completed", created_at: "2026-11-30T10:00:00Z", stripe_session_id: "cs_1" },
      ],
    });
    await page.goto("/payment-history");
    await waitForApp(page);
    await expect(page.getByText("Starter")).toBeVisible();
    await expectAccessible(page, "payment-history");
  });
});

test.describe("dialogs: keyboard, focus and axe", () => {
  test("sign-in prompt", async ({ page }) => {
    await mockEverything(page, { credits: 0, signedIn: false });
    await page.goto("/");
    await checkDialog(page, page.getByRole("button", { name: /Drag & drop your photo/ }), /sign in/i, "dialog-sign-in");
  });

  test("what's an animated photo", async ({ page }) => {
    await mockEverything(page, { credits: 5 });
    await page.goto("/");
    await checkDialog(page, page.getByRole("button", { name: "What's an animated photo?" }), /animated photo/i, "dialog-gif-info");
  });

  test("buy credits", async ({ page }) => {
    await mockEverything(page, { credits: 5 });
    await page.goto("/");
    await checkDialog(page, page.getByRole("button", { name: "Buy more" }), "Buy Credits", "dialog-pricing");
  });

  test("redeem promo code", async ({ page }) => {
    await mockEverything(page, { credits: 5 });
    await page.goto("/");
    await checkDialog(page, page.getByRole("button", { name: "Redeem promo code" }), /promo/i, "dialog-promo");
  });

  test("delete greeting confirmation", async ({ page }) => {
    await mockEverything(page, { credits: 5, history: true });
    await page.goto("/");
    const trigger = page.getByRole("button", { name: `Delete ${MESSAGE}` });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await expectAccessible(page, "dialog-delete");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("photo crop", async ({ page }) => {
    await mockEverything(page, { credits: 5 });
    await page.goto("/");
    await page.locator('input[type="file"]').setInputFiles(PORTRAIT);
    const dialog = page.getByRole("dialog", { name: "Reposition photo" });
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await expectAccessible(page, "dialog-crop");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("native app: credits badge and 'Manage your account'", async ({ page }) => {
    await mockEverything(page, { credits: 5, native: true });
    await page.goto("/");
    await expect(page.getByText("5 credits left", { exact: true })).toBeVisible();
    // No purchases or promo codes inside the app (App Store guideline 3.1.1).
    await expect(page.getByRole("button", { name: "Buy more" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Redeem promo code" })).toHaveCount(0);
    await checkDialog(page, page.getByRole("button", { name: "Manage" }), "Manage your account", "dialog-native-manage");
  });

  test("web: credits badge offers Buy more and promo codes", async ({ page }) => {
    await mockEverything(page, { credits: 5 });
    await page.goto("/");
    await expect(page.getByText("5 credits left", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Buy more" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Redeem promo code" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Manage" })).toHaveCount(0);
  });

  test("support chat", async ({ page }) => {
    await mockEverything(page, { credits: 5 });
    await page.goto("/");
    await checkDialog(page, page.getByRole("button", { name: "Open support chat" }), "Support chat", "dialog-support-chat");
  });
});

// WCAG 2.5.8 Target Size (Minimum): interactive targets at least 24×24 CSS px,
// except links inside running text (the "inline" exception). Checked at 390 px.
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sel = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="radio"], [role="slider"], [role="checkbox"], [role="switch"], [role="tab"]';
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none" || el.closest('[aria-hidden="true"], .sr-only')) continue;
      if (el.classList.contains("sr-only") || el.tabIndex < 0 && !el.matches('[role="radio"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Inline exception: a link that sits inside a sentence of other text.
      const parentText = (el.parentElement?.textContent ?? "").trim();
      const ownText = (el.textContent ?? "").trim();
      if (el.tagName === "A" && style.display === "inline" && parentText.length > ownText.length) continue;
      if (r.width < 24 || r.height < 24) {
        const name = el.getAttribute("aria-label") || ownText || el.getAttribute("name") || el.tagName;
        out.push(`${name.slice(0, 40)} (${Math.round(r.width)}×${Math.round(r.height)})`);
      }
    }
    return out;
  });
}

test.describe("touch targets ≥ 24px at 390px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const [name, url, opts] of [
    ["home", "/", { credits: 5, history: true }],
    ["legal", "/legal", { credits: 5 }],
    ["auth", "/auth", { credits: 0, signedIn: false }],
    ["payment-history", "/payment-history", { credits: 5 }],
  ] as const) {
    test(name, async ({ page }) => {
      await mockEverything(page, opts);
      await page.goto(url);
      await waitForApp(page);
      await page.waitForLoadState("networkidle");
      expect(await smallTargets(page)).toEqual([]);
    });
  }

  test("result screen", async ({ page }) => {
    await mockEverything(page, { credits: 5, history: true });
    await page.goto("/");
    await page.getByText(MESSAGE).click();
    // Generous wait: under full-suite load the mocked render + video load can be slow.
    await expect(page.getByTestId("result-video")).toHaveAttribute("data-final", "true", { timeout: 45_000 });
    await expect(page.getByRole("heading", { name: "Share your animation" })).toBeVisible({ timeout: 45_000 });
    expect(await smallTargets(page)).toEqual([]);
  });
});
