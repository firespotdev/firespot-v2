import { Types } from "mongoose";
import {
  generateHandoverToken,
  generateOrderPin,
  nextOrderSequence,
} from "./order-codes";

describe("order codes", () => {
  it("makes a 4-digit PIN, leading zeros kept", () => {
    const pins = Array.from({ length: 200 }, generateOrderPin);
    expect(pins.every((pin) => /^\d{4}$/.test(pin))).toBe(true);
    expect(new Set(pins).size).toBeGreaterThan(100);
  });

  it("makes an unguessable QR token", () => {
    const token = generateHandoverToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(generateHandoverToken()).not.toBe(token);
  });

  it("takes the next number for the shop atomically", async () => {
    const merchantId = new Types.ObjectId();
    const counterModel = {
      findOneAndUpdate: jest.fn(() => Promise.resolve({ seq: 7 })),
    };
    expect(
      await nextOrderSequence(counterModel as never, String(merchantId)),
    ).toBe(7);
    expect(counterModel.findOneAndUpdate).toHaveBeenCalledWith(
      { merchantId },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: "after" },
    );
  });
});
