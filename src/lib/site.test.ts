import { describe, expect, it } from "vitest";
import { SITE_URL, siteUrl } from "./site";

describe("site URL", () => {
  it("is the new domain", () => {
    expect(SITE_URL).toBe("https://gifspark.app");
  });
  it("builds absolute URLs", () => {
    expect(siteUrl()).toBe("https://gifspark.app/");
    expect(siteUrl("/legal")).toBe("https://gifspark.app/legal");
    expect(siteUrl("auth?native=1")).toBe("https://gifspark.app/auth?native=1");
  });
});
