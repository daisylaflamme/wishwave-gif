import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { FINAL, GEN_ID, MESSAGE, mockEverything, PORTRAIT, USER_ID } from "./support/backend";

// Full create flow with every backend mocked: Supabase auth/REST/storage, the
// Edge Functions (runway-generate, runway-poll, render-final → render worker)
// and Stripe. Runs in the desktop and mobile-390 projects.
test.describe("create flow", () => {
  test("upload → style + music → generate → download the final MP4", async ({ page }) => {
    test.setTimeout(120_000);
    const rec = await mockEverything(page, { credits: 5 });
    await page.goto("/");
    await expect(page.getByText("5 animations remaining")).toBeVisible();

    // Upload + crop
    await page.locator('input[type="file"]').setInputFiles(PORTRAIT);
    await expect(page.getByRole("dialog", { name: "Reposition photo" })).toBeVisible();
    await page.getByRole("button", { name: "Use this framing" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Customize
    await page.getByPlaceholder(/Add a message/).fill(MESSAGE);
    await page.getByRole("radiogroup", { name: "Motion Style" }).getByRole("radio", { name: /Thumbs Up/ }).click();
    // Chill is the default, so pick another track to prove the choice is sent.
    const music = page.getByRole("radiogroup", { name: "Music" });
    await expect(music.getByRole("radio", { name: /Chill/ })).toBeChecked();
    await music.getByRole("radio", { name: /Cheerful/ }).click();
    await page.getByRole("checkbox", { name: /I confirm I have permission/ }).click();

    // Generate (the first poll waits 5 s, as in production)
    await page.getByRole("button", { name: "Animate Photo" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Adding music and greeting…" })).toBeAttached({ timeout: 20_000 });

    const video = page.getByTestId("result-video");
    await expect(video).toHaveAttribute("data-final", "true", { timeout: 20_000 });

    // What was sent to the backend
    expect(rec.inserts[0]).toMatchObject({ user_id: USER_ID, motion_style: "thumbs_up", audio_style: "cheerful", recipient_name: MESSAGE, status: "generating_video" });
    expect(rec.functions.map((f) => f.name)).toEqual(["runway-generate", "runway-poll", "render-final"]);
    expect(rec.functions[0].body).toMatchObject({ motionStyle: "thumbs_up", frameStyle: "none", generationId: GEN_ID });
    expect(rec.functions[2].body).toEqual({ generationId: GEN_ID });
    expect(rec.uploads.some((u) => u.startsWith(`wishwave-uploads/${USER_ID}/`))).toBe(true);
    expect(rec.uploads).toContain(`wishwave-generated/${USER_ID}/${GEN_ID}.overlay.png`);

    // Download = the final MP4
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download video with music" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("gifspark-happy-birthday-zoe.mp4");
    expect(fs.readFileSync((await download.path())!).equals(FINAL)).toBe(true);
    expect(rec.stripe).toEqual([]);
  });

  test("with 0 credits: Animate is blocked and the pricing dialog opens without contacting Stripe", async ({ page }) => {
    const rec = await mockEverything(page, { credits: 0 });
    await page.goto("/");
    await expect(page.getByText("You're out of animation credits.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Animate Photo" })).toBeDisabled();

    await page.getByRole("button", { name: "Buy credits" }).click();
    const dialog = page.getByRole("dialog", { name: "Buy Credits" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("0 credits")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    expect(rec.functions.map((f) => f.name)).not.toContain("runway-generate");
    // Opening the dialog only loads the Stripe.js library (blocked here); no checkout
    // session is created and no Stripe API is called until a pack is chosen.
    expect(rec.functions.map((f) => f.name)).not.toContain("create-checkout");
    expect(rec.stripe.every((u) => /^https:\/\/js\.stripe\.com\/[^/]+\/stripe\.js$/.test(u))).toBe(true);
  });
});
