import { Types } from "mongoose";
import { OrderPayLinkRemindersService } from "./order-pay-link-reminders.service";

const NOW = new Date("2026-12-21T12:00:00Z");
const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(claimed = true) {
  const order = {
    _id: new Types.ObjectId(),
    merchantId: new Types.ObjectId(),
    sequence: 4,
    total: 2687.5,
    customerName: "Omotola",
    customerPhone: "+2348000000101",
    payLinkToken: "t".repeat(43),
    payLink: { expiresAt: new Date("2026-12-21T14:00:00Z") },
  };
  const filters: Record<string, unknown>[] = [];
  const orderModel = {
    find: jest.fn((filter: Record<string, unknown>) => {
      filters.push(filter);
      return { select: () => ({ limit: () => exec([order]) }) };
    }),
    findOneAndUpdate: jest.fn(() => exec(claimed ? order : null)),
  };
  const userModel = {
    findById: () => ({
      select: () => ({ lean: () => exec({ businessName: "Aliyah Stores" }) }),
    }),
  };
  const notifier = {
    push: jest.fn(() => Promise.resolve()),
    text: jest.fn(() => Promise.resolve(true)),
  };
  const service = new OrderPayLinkRemindersService(
    orderModel as never,
    userModel as never,
    notifier as never,
  );
  return { service, order, orderModel, notifier, filters };
}

describe("OrderPayLinkRemindersService.run", () => {
  it("tells the shop and the customer 2 hours before the link expires", async () => {
    const { service, order, notifier, filters } = setup();
    await service.run(NOW);
    expect(filters[0]).toEqual({
      status: "draft",
      "payLink.expiresAt": {
        $gt: NOW,
        $lte: new Date("2026-12-21T14:00:00Z"),
      },
      "payLink.remindedAt": null,
    });
    expect(notifier.push).toHaveBeenCalledWith(
      order.merchantId,
      "Order #004 isn't paid yet",
      "Omotola's payment link expires at 3:00 PM.",
      { type: "order.link_expiring", orderId: String(order._id) },
    );
    expect(notifier.text).toHaveBeenCalledWith(
      "+2348000000101",
      expect.stringMatching(
        /^Order #004 from Aliyah Stores: NGN 2,687\.50\. Your payment link expires at 3:00 PM\. Pay here: http.*\/order-link\/t{43}$/,
      ),
    );
  });

  it("stays quiet if the order was paid or already reminded", async () => {
    const { service, notifier } = setup(false);
    await service.run(NOW);
    expect(notifier.push).not.toHaveBeenCalled();
    expect(notifier.text).not.toHaveBeenCalled();
  });
});
