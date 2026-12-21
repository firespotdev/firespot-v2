import { Types } from "mongoose";
import { OrderRefunder } from "./order-refunder";
import { OrderTimersService } from "./order-timers.service";

/** A jest matcher typed as unknown, so lint accepts it in objects. */
const like = (shape: object): unknown => expect.objectContaining(shape);

const NOW = new Date("2026-12-09T12:00:00.000Z");
const merchantId = new Types.ObjectId();
const customerId = new Types.ObjectId();

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function newOrder(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    merchantId,
    customerUserId: customerId,
    sequence: 3,
    status: "new",
    changePending: false,
    fulfilment: { mode: "pickup", deliveredBy: null },
    total: 9025,
    paystackReference: "CHK-ABC",
    confirmDeadline: new Date("2026-12-09T11:00:00.000Z"),
    ...overrides,
  };
}

function setup(
  opts: {
    due?: Record<string, unknown>[];
    out?: Record<string, unknown>[];
    raced?: boolean;
    refundFails?: boolean;
    lapsed?: Record<string, unknown>[];
    verifyStatus?: string;
  } = {},
) {
  const orderModel = {
    find: jest.fn((filter: Record<string, unknown>) => ({
      limit: () =>
        exec(
          filter.status === "new"
            ? (opts.due ?? [])
            : filter.status === "on_the_way"
              ? (opts.out ?? [])
              : [],
        ),
    })),
    findOneAndUpdate: jest.fn(
      (_filter: unknown, update: { $set: Record<string, unknown> }) =>
        exec(
          opts.raced
            ? null
            : {
                ...[...(opts.due ?? []), ...(opts.out ?? [])][0],
                ...update.$set,
              },
        ),
    ),
    updateOne: jest.fn(() => Promise.resolve({})),
    countDocuments: jest.fn(() => Promise.resolve(0)),
  };
  const checkoutModel = {
    find: jest.fn(() => ({ limit: () => exec(opts.lapsed ?? []) })),
    findOneAndUpdate: jest.fn((filter: { _id: unknown }) =>
      exec({ _id: filter._id, status: "expired" }),
    ),
  };
  const userModel = {
    findById: jest.fn(() => ({
      select: () => ({
        lean: () => exec({ businessName: "Theatre of Dreams" }),
      }),
    })),
  };
  const paystack = {
    createRefund: jest.fn(() =>
      opts.refundFails
        ? Promise.reject(new Error("Paystack is down"))
        : Promise.resolve({ id: 99, status: "pending" }),
    ),
    verifyTransaction: jest.fn(() =>
      Promise.resolve({
        id: 1,
        status: opts.verifyStatus ?? "abandoned",
        reference: "CHK-OLD",
        amount: 100,
      }),
    ),
  };
  const payments = {
    confirmPayment: jest.fn(() => Promise.resolve(null)),
    releaseHold: jest.fn(() => Promise.resolve()),
  };
  const notifier = {
    emit: jest.fn(),
    push: jest.fn(() => Promise.resolve()),
    textCustomer: jest.fn(() => Promise.resolve()),
  };
  const linkReminders = { run: jest.fn(() => Promise.resolve()) };
  const riderLinks = { run: jest.fn(() => Promise.resolve()) };
  const completion = {
    finish: jest.fn(() => Promise.resolve()),
    retryMissingSales: jest.fn(() => Promise.resolve()),
  };
  const changes = { applyDue: jest.fn(() => Promise.resolve(0)) };
  const service = new OrderTimersService(
    orderModel as never,
    checkoutModel as never,
    userModel as never,
    paystack as never,
    payments as never,
    notifier as never,
    completion as never,
    new OrderRefunder(orderModel as never, paystack as never),
    changes as never,
    linkReminders as never,
    riderLinks as never,
  );
  return {
    changes,
    service,
    orderModel,
    checkoutModel,
    paystack,
    payments,
    notifier,
    completion,
  };
}

describe("OrderTimersService.cancelMissedOrders", () => {
  it("cancels a new order past its deadline, refunds it in full and tells both", async () => {
    const order = newOrder();
    const { service, orderModel, paystack, notifier } = setup({ due: [order] });

    expect(await service.cancelMissedOrders(NOW)).toBe(1);

    const [filter, update] = orderModel.findOneAndUpdate.mock
      .calls[0] as unknown as [
      Record<string, unknown>,
      { $set: Record<string, unknown>; $push: { timeline: { type: string } } },
    ];
    expect(filter).toEqual({
      _id: order._id,
      status: "new",
      changePending: false,
    });
    expect(update.$set).toMatchObject({
      status: "cancelled",
      cancellation: { by: "system", cause: "timeout", at: NOW },
    });
    expect(update.$push.timeline.type).toBe("timed_out");
    expect(paystack.createRefund).toHaveBeenCalledWith({
      transaction: "CHK-ABC",
      amount: 902500,
      customerNote: "Refund for order #003",
    });
    expect(notifier.push).toHaveBeenCalledWith(
      merchantId,
      "Missed order #003",
      expect.any(String),
      expect.objectContaining({ type: "order.missed" }),
    );
    expect(notifier.push).toHaveBeenCalledWith(
      customerId,
      "Order #003 was cancelled",
      "Theatre of Dreams didn't confirm it in time. Your NGN 9,025.00 refund is on its way.",
      expect.objectContaining({ type: "order.cancelled" }),
    );
    expect(notifier.textCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ _id: order._id }),
      ["Order #003 was cancelled", expect.stringContaining("refund")],
    );
  });

  it("records whether the missed order counts against the shop", async () => {
    const { service, orderModel } = setup({ due: [newOrder()] });
    await service.cancelMissedOrders(NOW);
    expect(orderModel.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: { "cancellation.countsAgainstShop": false },
    });
  });

  it("leaves an order the shop confirmed at the last moment", async () => {
    const { service, paystack } = setup({ due: [newOrder()], raced: true });
    expect(await service.cancelMissedOrders(NOW)).toBe(0);
    expect(paystack.createRefund).not.toHaveBeenCalled();
  });

  it("records a refund Paystack refused so it can be retried", async () => {
    const { service, orderModel } = setup({
      due: [newOrder()],
      refundFails: true,
    });
    await service.cancelMissedOrders(NOW);
    expect(orderModel.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: {
        refund: like({
          status: "failed",
          error: "Paystack is down",
          tries: 1,
        }),
      },
    });
  });
});

describe("OrderTimersService.tick", () => {
  it("applies unanswered changes before cancelling missed orders", async () => {
    const { service, changes } = setup();
    await service.tick(NOW);
    expect(changes.applyDue).toHaveBeenCalledWith(NOW);
  });
});

describe("OrderTimersService.handleRefundWebhook", () => {
  it("marks the order refund processed", async () => {
    const { service, orderModel } = setup();
    await service.handleRefundWebhook("refund.processed", {
      id: 99,
      transaction: { reference: "CHK-ABC" },
    });
    expect(orderModel.updateOne).toHaveBeenCalledWith(
      { "refund.paystackRefundId": 99 },
      { $set: { "refund.status": "processed" } },
    );
  });
});

describe("OrderTimersService.lapseUnpaidCheckouts", () => {
  it("lets an unpaid checkout go and gives back its held limit", async () => {
    const checkout = {
      _id: new Types.ObjectId(),
      paystackReference: "CHK-OLD",
    };
    const { service, payments } = setup({ lapsed: [checkout] });
    await service.lapseUnpaidCheckouts(NOW);
    expect(payments.confirmPayment).not.toHaveBeenCalled();
    expect(payments.releaseHold).toHaveBeenCalled();
  });

  it("makes the order when Paystack says it was paid after all", async () => {
    const checkout = {
      _id: new Types.ObjectId(),
      paystackReference: "CHK-OLD",
    };
    const { service, payments } = setup({
      lapsed: [checkout],
      verifyStatus: "success",
    });
    await service.lapseUnpaidCheckouts(NOW);
    expect(payments.confirmPayment).toHaveBeenCalledWith(
      "CHK-OLD",
      expect.objectContaining({ status: "success" }),
    );
    expect(payments.releaseHold).not.toHaveBeenCalled();
  });
});

describe("OrderTimersService.autoCompleteOrders", () => {
  const outOrder = (sentOutAt: Date) =>
    newOrder({
      status: "on_the_way",
      fulfilment: { mode: "delivery", deliveredBy: "rider" },
      sentOutAt,
    });

  it("completes an own delivery out for 24 hours, with no scan", async () => {
    const { service, orderModel, completion } = setup({
      out: [outOrder(new Date("2026-12-08T11:00:00.000Z"))],
    });
    await expect(service.autoCompleteOrders(NOW)).resolves.toBe(1);
    expect(orderModel.find).toHaveBeenCalledWith({
      status: "on_the_way",
      "fulfilment.deliveredBy": { $ne: "courier" },
      sentOutAt: { $lte: new Date("2026-12-08T12:00:00.000Z") },
    });
    const [filter, update] = orderModel.findOneAndUpdate.mock
      .calls[0] as unknown as [
      { status: string },
      { $set: { status: string; handover: { method: string } } },
    ];
    expect(filter.status).toBe("on_the_way");
    expect(update.$set.status).toBe("completed");
    expect(update.$set.handover.method).toBe("auto");
    expect(completion.finish).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the order was handed over in the meantime", async () => {
    const { service, completion } = setup({
      out: [outOrder(new Date("2026-12-08T11:00:00.000Z"))],
      raced: true,
    });
    await expect(service.autoCompleteOrders(NOW)).resolves.toBe(0);
    expect(completion.finish).not.toHaveBeenCalled();
  });
});
