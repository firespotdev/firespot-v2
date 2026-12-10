import { Types } from "mongoose";
import { withDefaults } from "./order-settings";
import { OrderPaymentService } from "./order-payment.service";

const merchantId = new Types.ObjectId();
const customerId = new Types.ObjectId();
const spotId = new Types.ObjectId();
const productId = new Types.ObjectId();
const draftId = new Types.ObjectId();
const REF = "CHK-ABC";
const PAID_AT = "2026-12-09T10:00:00.000Z";

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const lean = <T>(value: T) => ({
  select: () => ({ lean: () => exec(value) }),
});

function checkoutDoc(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    merchantId,
    customerUserId: customerId,
    customerName: "Ada",
    customerPhone: "+2348000000000",
    spotId,
    items: [
      {
        productId,
        name: "Sunset Spritz",
        valueIds: [],
        quantity: 2,
        unitPrice: 3500,
        lineTotal: 7000,
      },
    ],
    fulfilment: {
      mode: "delivery",
      areaId: "island",
      areaName: "Lagos Island",
      address: "1 Broad St",
    },
    subtotal: 7000,
    vatRate: 0.075,
    vat: 525,
    deliveryFee: 1500,
    total: 9025,
    status: "pending",
    paystackReference: REF,
    capReservationDay: "2026-12-09",
    capReservationAmount: 9025,
    capReservationStatus: "active",
    ...overrides,
  };
}

const paid = (amountKobo = 902500) => ({
  id: 42,
  status: "success",
  reference: REF,
  amount: amountKobo,
  currency: "NGN",
  paid_at: PAID_AT,
});

function setup(
  opts: {
    checkout?: Record<string, unknown> | null;
    claimed?: boolean;
    settings?: Record<string, unknown>;
    stockOk?: boolean;
    draftTaken?: boolean;
  } = {},
) {
  const checkout = opts.checkout === undefined ? checkoutDoc() : opts.checkout;
  const created: Record<string, unknown>[] = [];
  const checkoutModel = {
    findOne: jest.fn(() => exec(checkout)),
    findById: jest.fn(() => exec(checkout)),
    findOneAndUpdate: jest.fn(
      (_filter: unknown, update: { $set?: Record<string, unknown> }) =>
        exec(
          opts.claimed === false || !checkout
            ? null
            : { ...checkout, ...(update.$set ?? {}) },
        ),
    ),
    updateOne: jest.fn(() => Promise.resolve({})),
  };
  const orderModel = {
    findById: jest.fn(() => exec({ _id: "existing-order" })),
    findOne: jest.fn(() => exec(null)),
    findOneAndUpdate: jest.fn(
      (_filter: unknown, update: { $set: Record<string, unknown> }) =>
        exec(
          opts.draftTaken
            ? null
            : { _id: draftId, sequence: 4, status: "draft", ...update.$set },
        ),
    ),
    create: jest.fn((doc: Record<string, unknown>) => {
      created.push(doc);
      return Promise.resolve({ _id: new Types.ObjectId(), ...doc });
    }),
  };
  const counterModel = {
    findOneAndUpdate: jest.fn(() => Promise.resolve({ seq: 7 })),
  };
  const productModel = {
    updateOne: jest.fn(() =>
      Promise.resolve({ modifiedCount: opts.stockOk === false ? 0 : 1 }),
    ),
  };
  const userModel = {
    findById: jest.fn(() => lean({ shopPolicies: { returns: true } })),
  };
  const settings = {
    get: jest.fn(() => Promise.resolve(withDefaults(opts.settings ?? {}))),
  };
  const sales = { releaseOrderCollection: jest.fn(() => Promise.resolve()) };
  const notifier = { emit: jest.fn(), push: jest.fn(() => Promise.resolve()) };
  const service = new OrderPaymentService(
    checkoutModel as never,
    orderModel as never,
    counterModel as never,
    productModel as never,
    userModel as never,
    settings as never,
    sales as never,
    notifier as never,
  );
  return {
    service,
    checkoutModel,
    orderModel,
    productModel,
    sales,
    notifier,
    created,
  };
}

describe("OrderPaymentService.confirmPayment", () => {
  it("makes a new order with a confirm deadline, codes and the policies", async () => {
    const { service, created, sales, notifier } = setup({
      settings: { confirmWithinMinutes: 120 },
    });
    await service.confirmPayment(REF, paid());

    expect(created).toHaveLength(1);
    const order = created[0];
    expect(order).toMatchObject({
      sequence: 7,
      status: "new",
      source: "checkout",
      total: 9025,
      paystackReference: REF,
      paystackTransactionId: 42,
      policySnapshot: { returns: true },
      fulfilment: expect.objectContaining({
        mode: "delivery",
        deliveredBy: null,
      }),
    });
    expect(order.confirmDeadline).toEqual(new Date("2026-12-09T12:00:00.000Z"));
    expect(order.pin).toMatch(/^\d{4}$/);
    expect(typeof order.handoverToken).toBe("string");
    expect(
      (order.timeline as Array<{ type: string }>).map((t) => t.type),
    ).toEqual(["paid"]);
    expect(sales.releaseOrderCollection).toHaveBeenCalledWith(
      merchantId,
      "2026-12-09",
      9025,
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(notifier.push).toHaveBeenCalledWith(
      merchantId,
      "New order #007",
      "NGN 9,025.00 · 2 items · Delivery to Lagos Island",
      expect.objectContaining({ type: "order.new" }),
    );
  });

  it("ignores a payment for the wrong amount", async () => {
    const { service, created } = setup();
    expect(await service.confirmPayment(REF, paid(100))).toBeNull();
    expect(created).toHaveLength(0);
  });

  it("returns the order already made for a redelivered webhook", async () => {
    const { service, created, orderModel } = setup({
      checkout: checkoutDoc({ orderId: new Types.ObjectId(), status: "paid" }),
    });
    await service.confirmPayment(REF, paid());
    expect(created).toHaveLength(0);
    expect(orderModel.findById).toHaveBeenCalled();
  });

  it("does not make a second order when another delivery got there first", async () => {
    const { service, created } = setup({ claimed: false });
    await service.confirmPayment(REF, paid());
    expect(created).toHaveLength(0);
  });

  it("ignores a reference it doesn't know", async () => {
    const { service, created } = setup({ checkout: null });
    expect(await service.confirmPayment("CHK-NOPE", paid())).toBeNull();
    expect(created).toHaveLength(0);
  });

  it("auto-accepts into Preparing and holds the stock", async () => {
    const { service, created, productModel } = setup({
      settings: { autoAccept: true },
    });
    await service.confirmPayment(REF, paid());
    expect(created[0]).toMatchObject({
      status: "preparing",
      confirmDeadline: undefined,
    });
    expect(
      (created[0].timeline as Array<{ type: string }>).map((t) => t.type),
    ).toEqual(["paid", "confirmed"]);
    expect(productModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: productId }),
      { $inc: { "stock.$.quantity": -2 } },
    );
  });

  it("leaves an auto-accept order New when the stock has run out", async () => {
    const { service, created } = setup({
      settings: { autoAccept: true },
      stockOk: false,
    });
    await service.confirmPayment(REF, paid());
    expect(created[0].status).toBe("new");
    expect(created[0].confirmDeadline).toBeInstanceOf(Date);
  });
});

describe("OrderPaymentService.failPayment", () => {
  it("marks the checkout failed and gives back the held limit", async () => {
    const { service, checkoutModel, sales } = setup();
    await service.failPayment(REF, "Card declined");
    expect(checkoutModel.findOneAndUpdate).toHaveBeenCalledWith(
      { paystackReference: REF, status: "pending" },
      { $set: { status: "failed", failureReason: "Card declined" } },
      { returnDocument: "after" },
    );
    expect(sales.releaseOrderCollection).toHaveBeenCalled();
  });
});

describe("OrderPaymentService paying a seller's link", () => {
  it("makes the seller's draft New in place, keeping its number", async () => {
    const { service, orderModel, created } = setup({
      checkout: checkoutDoc({ draftOrderId: draftId }),
    });
    const order = await service.confirmPayment(REF, paid());
    expect(created).toHaveLength(0);
    const [filter, update] = orderModel.findOneAndUpdate.mock
      .calls[0] as unknown as [
      unknown,
      { $set: Record<string, unknown>; $unset: unknown },
    ];
    expect(filter).toEqual({
      _id: draftId,
      status: { $in: ["draft", "archived"] },
    });
    expect(update.$set).toMatchObject({
      status: "new",
      customerUserId: customerId,
      total: 9025,
      paystackReference: REF,
    });
    expect(update.$unset).toEqual({ payLink: 1 });
    expect(order?.sequence).toBe(4);
  });

  it("still makes an order when the draft was paid another way", async () => {
    const { service, created } = setup({
      checkout: checkoutDoc({ draftOrderId: draftId }),
      draftTaken: true,
    });
    await service.confirmPayment(REF, paid());
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ source: "seller", sequence: 7 });
  });
});
