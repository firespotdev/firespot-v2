import { Types } from "mongoose";
import { markStrike, STRIKE_WINDOW_MS } from "./order-strikes";

const anyId: unknown = expect.any(Types.ObjectId);

const NOW = new Date("2026-12-10T10:41:00.000Z");
const merchantId = new Types.ObjectId();

function setup(earlier: number) {
  const orderModel = {
    countDocuments: jest.fn(() => Promise.resolve(earlier)),
    updateOne: jest.fn(() => Promise.resolve({})),
  };
  return { orderModel };
}

const order = (cause: string) => ({
  _id: new Types.ObjectId(),
  merchantId,
  cancellation: { by: "seller", cause, at: NOW },
});

describe("markStrike", () => {
  it("lets the first missed order or seller cancellation in 30 days off", async () => {
    const { orderModel } = setup(0);
    const counts = await markStrike(
      orderModel as never,
      order("seller_cancel"),
    );
    expect(counts).toBe(false);
    expect(orderModel.countDocuments).toHaveBeenCalledWith({
      merchantId,
      status: "cancelled",
      _id: { $ne: anyId },
      "cancellation.cause": { $in: ["timeout", "seller_cancel"] },
      "cancellation.at": { $gte: new Date(NOW.getTime() - STRIKE_WINDOW_MS) },
    });
    expect(orderModel.updateOne).toHaveBeenCalledWith(
      { _id: anyId },
      { $set: { "cancellation.countsAgainstShop": false } },
    );
  });

  it("counts the second one", async () => {
    const { orderModel } = setup(1);
    expect(
      await markStrike(orderModel as never, order("timeout") as never),
    ).toBe(true);
  });

  it("never counts a customer cancellation or a rejected change", async () => {
    for (const cause of ["customer_cancel", "change_rejected"]) {
      const { orderModel } = setup(3);
      expect(await markStrike(orderModel as never, order(cause) as never)).toBe(
        false,
      );
      expect(orderModel.countDocuments).not.toHaveBeenCalled();
    }
  });
});
