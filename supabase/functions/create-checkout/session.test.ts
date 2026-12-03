import { describe, expect, it } from "vitest";
import { checkoutSessionParams } from "./session.ts";

const order = { priceId: "credits_3_onetime", stripePriceId: "price_123", returnUrl: "https://gifspark.app/payment-success" };

describe("checkoutSessionParams", () => {
  it("sends the receipt to the verified user's email", () => {
    const params = checkoutSessionParams({ id: "user-1", email: "zoe@example.com" }, order);
    expect(params.payment_intent_data.receipt_email).toBe("zoe@example.com");
    expect(params.customer_email).toBe("zoe@example.com");
    expect(params.payment_intent_data.metadata).toEqual({ userId: "user-1", priceId: "credits_3_onetime" });
    expect(params.line_items).toEqual([{ price: "price_123", quantity: 1 }]);
  });

  it("ignores any email or user id that arrives with the request", () => {
    const body = { ...order, email: "evil@example.com", receipt_email: "evil@example.com", customer_email: "evil@example.com", userId: "evil" };
    const params = checkoutSessionParams({ id: "user-1", email: "zoe@example.com" }, body);
    expect(JSON.stringify(params)).not.toContain("evil");
  });

  it("leaves the email fields out when the account has no email", () => {
    const params = checkoutSessionParams({ id: "user-1" }, order);
    expect(params).not.toHaveProperty("customer_email");
    expect(params.payment_intent_data).not.toHaveProperty("receipt_email");
  });
});
