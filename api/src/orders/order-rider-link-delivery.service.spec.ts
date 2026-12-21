import { Types } from "mongoose";
import { OrderRiderLinkDeliveryService } from "./order-rider-link-delivery.service";

const NOW = new Date("2026-12-22T12:00:00Z");
const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(status: "delivered" | "failed" | "pending" | Error) {
  const order = { _id: new Types.ObjectId(), riderLink: { messageId: "m1" } };
  const find = jest.fn((filter: unknown) => ({
    limit: () => exec(filter ? [order] : []),
  }));
  const updateOne = jest.fn(() => exec({}));
  const sms = {
    deliveryStatus: jest.fn(() =>
      status instanceof Error
        ? Promise.reject(status)
        : Promise.resolve(status),
    ),
  };
  const service = new OrderRiderLinkDeliveryService(
    { find, updateOne } as never,
    sms as never,
  );
  return { service, order, find, updateOne, sms };
}

describe("OrderRiderLinkDeliveryService.run", () => {
  it("asks about links sent in the last hour that have no answer", async () => {
    const t = setup("pending");
    await t.service.run(NOW);
    expect(t.find).toHaveBeenCalledWith({
      status: "on_the_way",
      "riderLink.messageId": { $exists: true },
      "riderLink.deliveredAt": null,
      "riderLink.failedAt": null,
      "riderLink.sentAt": { $gt: new Date("2026-12-22T11:00:00Z") },
    });
    expect(t.sms.deliveryStatus).toHaveBeenCalledWith("m1");
    expect(t.updateOne).not.toHaveBeenCalled();
  });

  it.each([
    ["delivered", "riderLink.deliveredAt"],
    ["failed", "riderLink.failedAt"],
  ] as const)(
    "records a text that %s, for that send only",
    async (s, field) => {
      const t = setup(s);
      await t.service.run(NOW);
      expect(t.updateOne).toHaveBeenCalledWith(
        { _id: t.order._id, "riderLink.messageId": "m1" },
        { $set: { [field]: NOW } },
      );
    },
  );

  it("asks again later when the provider can't be reached", async () => {
    const t = setup(new Error("down"));
    await expect(t.service.run(NOW)).resolves.toBeUndefined();
    expect(t.updateOne).not.toHaveBeenCalled();
  });
});
