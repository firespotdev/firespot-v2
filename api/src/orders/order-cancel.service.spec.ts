import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { OrderCancelService } from "./order-cancel.service";

const merchantId = new Types.ObjectId();
const customerId = new Types.ObjectId();
const saleId = new Types.ObjectId();
const productId = new Types.ObjectId();
const MERCHANT = String(merchantId);
const CUSTOMER = String(customerId);

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const chain = <T>(value: T) => ({
  select: () => ({ lean: () => exec(value) }),
  lean: () => exec(value),
  exec: () => Promise.resolve(value),
});

function orderDoc(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    merchantId,
    customerUserId: customerId,
    customerName: "Omotola Adewale",
    sequence: 1,
    spotId: new Types.ObjectId(),
    items: [
      {
        productId,
        name: "Spritz",
        quantity: 2,
        unitPrice: 6000,
        lineTotal: 12000,
      },
    ],
    fulfilment: { mode: "delivery", deliveredBy: null },
    status: "new",
    changePending: false,
    total: 14400,
    paystackReference: "CHK-1",
    timeline: [],
    ...overrides,
  };
}

function setup(
  order: Record<string, unknown> | null,
  opts: { strikes?: number } = {},
) {
  let current = order;
  const orderModel = {
    findOne: jest.fn(() => exec(current)),
    findOneAndUpdate: jest.fn(
      (
        _filter: unknown,
        update: { $set: Record<string, unknown>; $push?: unknown },
      ) => {
        current = current ? { ...current, ...update.$set } : null;
        return exec(current);
      },
    ),
    updateOne: jest.fn(() => Promise.resolve({})),
    countDocuments: jest.fn(() => Promise.resolve(opts.strikes ?? 0)),
  };
  const productModel = {
    updateOne: jest.fn(() => Promise.resolve({ modifiedCount: 1 })),
  };
  const userModel = {
    findById: jest.fn(() => chain({ businessName: "Aliyah Bada Stores" })),
  };
  const refunder = { full: jest.fn(() => Promise.resolve()) };
  const refunds = {
    requestRefund: jest.fn(() =>
      Promise.resolve({ _id: new Types.ObjectId(), status: "pending" }),
    ),
  };
  const notifier = { orderChanged: jest.fn(() => Promise.resolve()) };
  const service = new OrderCancelService(
    orderModel as never,
    productModel as never,
    userModel as never,
    refunder as never,
    refunds as never,
    notifier as never,
  );
  return { service, orderModel, productModel, refunder, refunds, notifier };
}

describe("OrderCancelService.sellerCancel", () => {
  it("cancels a new order with the reason, refunds it and tells the customer", async () => {
    const t = setup(orderDoc());
    const order = await t.service.sellerCancel(
      MERCHANT,
      String(new Types.ObjectId()),
      "cant_fulfil_today",
    );
    expect(order.status).toBe("cancelled");
    expect(order.cancellation).toEqual(
      expect.objectContaining({
        by: "seller",
        cause: "seller_cancel",
        reason: "cant_fulfil_today",
      }),
    );
    expect(t.refunder.full).toHaveBeenCalled();
    expect(t.productModel.updateOne).not.toHaveBeenCalled();
    expect(t.notifier.orderChanged).toHaveBeenCalledWith(expect.anything(), {
      customer: [
        "Order #001 was cancelled",
        "Aliyah Bada Stores cancelled because they can’t fulfil today. NGN 14,400.00 is on its way back to you.",
      ],
    });
  });

  it("puts held stock back when the order was already confirmed", async () => {
    const t = setup(orderDoc({ status: "preparing" }));
    await t.service.sellerCancel(
      MERCHANT,
      String(new Types.ObjectId()),
      "out_of_stock",
    );
    expect(t.productModel.updateOne).toHaveBeenCalled();
  });

  it("counts it against the shop from the second in 30 days", async () => {
    const t = setup(orderDoc(), { strikes: 1 });
    await t.service.sellerCancel(
      MERCHANT,
      String(new Types.ObjectId()),
      "other",
    );
    expect(t.orderModel.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: { "cancellation.countsAgainstShop": true },
    });
  });

  it("withdraws a change the customer hasn't answered", async () => {
    const t = setup(
      orderDoc({ changePending: true, changeRequest: { status: "pending" } }),
    );
    const order = await t.service.sellerCancel(
      MERCHANT,
      String(new Types.ObjectId()),
      "other",
    );
    expect(order.changePending).toBe(false);
    expect(order["changeRequest.status"]).toBe("withdrawn");
  });

  it("refuses once the order has gone out", async () => {
    const t = setup(orderDoc({ status: "on_the_way" }));
    await expect(
      t.service.sellerCancel(MERCHANT, String(new Types.ObjectId()), "other"),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(t.refunder.full).not.toHaveBeenCalled();
  });

  it("can't touch another shop's order", async () => {
    const t = setup(null);
    await expect(
      t.service.sellerCancel(MERCHANT, String(new Types.ObjectId()), "other"),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("OrderCancelService.customerCancel", () => {
  it("cancels a new order for free and tells the shop", async () => {
    const t = setup(orderDoc());
    const order = await t.service.customerCancel(
      CUSTOMER,
      String(new Types.ObjectId()),
    );
    expect(order.status).toBe("cancelled");
    expect(t.refunder.full).toHaveBeenCalled();
    expect(t.orderModel.countDocuments).not.toHaveBeenCalled();
    expect(t.notifier.orderChanged).toHaveBeenCalledWith(expect.anything(), {
      seller: [
        "Order #001 was cancelled",
        "Omotola Adewale cancelled before you confirmed. They’ve been refunded.",
      ],
    });
  });

  it("refuses after the shop has confirmed", async () => {
    const t = setup(orderDoc({ status: "preparing" }));
    await expect(
      t.service.customerCancel(CUSTOMER, String(new Types.ObjectId())),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("OrderCancelService.refundCompleted", () => {
  const completed = () => orderDoc({ status: "completed", saleId });

  it("refunds a completed order in full through the sale", async () => {
    const t = setup(completed());
    await t.service.refundCompleted(MERCHANT, String(new Types.ObjectId()), {
      kind: "full",
      idempotencyKey: "key-1",
    });
    expect(t.refunds.requestRefund).toHaveBeenCalledWith(MERCHANT, {
      saleId: String(saleId),
      amountKobo: 1440000,
      idempotencyKey: "key-1",
      customerNote: "Refund for order #001",
      merchantNote: undefined,
    });
  });

  it("refunds part with a reason and tells the customer", async () => {
    const t = setup(completed());
    await t.service.refundCompleted(MERCHANT, String(new Types.ObjectId()), {
      kind: "part",
      amount: 4300,
      reason: "La flame cologne was missing",
      idempotencyKey: "key-2",
    });
    expect(t.refunds.requestRefund).toHaveBeenCalledWith(
      MERCHANT,
      expect.objectContaining({
        amountKobo: 430000,
        customerNote: "La flame cologne was missing",
        merchantNote: "La flame cologne was missing",
      }),
    );
    expect(t.notifier.orderChanged).toHaveBeenCalledWith(expect.anything(), {
      customer: [
        "Refund for order #001",
        "Aliyah Bada Stores is refunding NGN 4,300.00 to how you paid.",
      ],
    });
  });

  it.each([
    ["no reason", { kind: "part", amount: 4300 }],
    ["no amount", { kind: "part", reason: "Missing" }],
    ["more than was paid", { kind: "part", amount: 20000, reason: "Missing" }],
    ["nothing", { kind: "part", amount: 0, reason: "Missing" }],
  ])("refuses a part refund with %s", async (_label, dto) => {
    const t = setup(completed());
    await expect(
      t.service.refundCompleted(MERCHANT, String(new Types.ObjectId()), {
        idempotencyKey: "k",
        ...(dto as object),
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(t.refunds.requestRefund).not.toHaveBeenCalled();
  });

  it("refuses an order that isn't completed", async () => {
    const t = setup(orderDoc({ status: "ready" }));
    await expect(
      t.service.refundCompleted(MERCHANT, String(new Types.ObjectId()), {
        kind: "full",
        idempotencyKey: "k",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
