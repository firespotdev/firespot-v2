import { BadRequestException, ConflictException } from "@nestjs/common";
import { model, Types } from "mongoose";
import { OrderSchema } from "../schemas/order.schema";
import { CHANGE_WINDOW_MS } from "./order-change";
import { OrderChangeService } from "./order-change.service";

/** A jest matcher typed as unknown, so lint accepts it in objects. */
const like = (shape: object): unknown => expect.objectContaining(shape);

const NOW = new Date("2026-12-10T10:35:00.000Z");
const merchantId = new Types.ObjectId();
const customerId = new Types.ObjectId();
const MERCHANT = String(merchantId);
const CUSTOMER = String(customerId);
const ID = String(new Types.ObjectId());

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const chain = <T>(value: T) => ({
  select: () => ({ lean: () => exec(value) }),
});

const ITEMS = [
  { name: "MMG Homme Perfume", quantity: 2, unitPrice: 4000, lineTotal: 8000 },
  { name: "La flame cologne", quantity: 1, unitPrice: 4000, lineTotal: 4000 },
];

const pendingChange = {
  status: "pending",
  requestedAt: NOW,
  deadline: new Date(NOW.getTime() + CHANGE_WINDOW_MS),
  lines: [
    { index: 0, name: "MMG Homme Perfume", from: 2, to: 2 },
    { index: 1, name: "La flame cologne", from: 1, to: 0 },
  ],
  subtotal: 8000,
  vat: 600,
  deliveryFee: 1500,
  total: 10100,
  refund: 4300,
};

function orderDoc(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    merchantId,
    customerUserId: customerId,
    customerName: "Omotola Adewale",
    sequence: 1,
    items: ITEMS,
    fulfilment: { mode: "delivery", deliveredBy: null },
    status: "new",
    changePending: false,
    subtotal: 12000,
    vatRate: 0.075,
    vat: 900,
    deliveryFee: 1500,
    total: 14400,
    confirmDeadline: new Date(NOW.getTime() + 30 * 60_000),
    timeline: [],
    ...overrides,
  };
}

function setup(
  order: Record<string, unknown> | null,
  opts: { due?: unknown[]; raced?: boolean } = {},
) {
  let current = order;
  const orderModel = {
    findOne: jest.fn(() => exec(current)),
    find: jest.fn(() => ({ limit: () => exec(opts.due ?? []) })),
    findOneAndUpdate: jest.fn(
      (_filter: unknown, update: { $set: Record<string, unknown> }) => {
        if (opts.raced) return exec(null);
        current = { ...(current ?? (opts.due?.[0] as object)), ...update.$set };
        return exec(current);
      },
    ),
  };
  const userModel = {
    findById: jest.fn(() => chain({ businessName: "Aliyah Bada Stores" })),
  };
  const refunder = {
    full: jest.fn(() => Promise.resolve()),
    forChange: jest.fn(() => Promise.resolve()),
  };
  const notifier = { orderChanged: jest.fn(() => Promise.resolve()) };
  const service = new OrderChangeService(
    orderModel as never,
    userModel as never,
    refunder as never,
    notifier as never,
  );
  return { service, orderModel, refunder, notifier };
}

describe("OrderChangeService.send", () => {
  it("holds the change for the customer to answer within the hour", async () => {
    const t = setup(orderDoc());
    const order = await t.service.send(
      MERCHANT,
      String(new Types.ObjectId()),
      { lines: [{ index: 1, quantity: 0 }], reason: "out_of_stock" },
      NOW,
    );
    expect(order.changePending).toBe(true);
    expect(order.changeRequest).toEqual(
      expect.objectContaining({
        total: 10100,
        refund: 4300,
        reason: "out_of_stock",
      }),
    );
    expect(t.orderModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: "new", changePending: false }),
      expect.objectContaining({
        $push: { timeline: like({ type: "change_sent" }) },
      }),
      expect.anything(),
    );
    expect(t.notifier.orderChanged).toHaveBeenCalledWith(expect.anything(), {
      customer: [
        "Aliyah Bada Stores changed order #001",
        "Accept it to get NGN 4,300.00 back, or cancel for a full refund. If you don’t answer within an hour, the change applies.",
      ],
    });
  });

  it("only changes a new order", async () => {
    const t = setup(orderDoc({ status: "preparing" }));
    await expect(
      t.service.send(MERCHANT, ID, { lines: [{ index: 1, quantity: 0 }] }, NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("allows one open change at a time", async () => {
    const t = setup(
      orderDoc({ changePending: true, changeRequest: pendingChange }),
    );
    await expect(
      t.service.send(MERCHANT, ID, { lines: [{ index: 0, quantity: 1 }] }, NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("turns a bad edit into a 400", async () => {
    const t = setup(orderDoc());
    await expect(
      t.service.send(MERCHANT, ID, { lines: [{ index: 0, quantity: 5 }] }, NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("OrderChangeService.accept", () => {
  it("applies the change, refunds the difference and tells the shop", async () => {
    const t = setup(
      orderDoc({ changePending: true, changeRequest: pendingChange }),
    );
    const order = await t.service.accept(CUSTOMER, ID, NOW);
    expect(order).toEqual(
      expect.objectContaining({
        changePending: false,
        items: [ITEMS[0]],
        subtotal: 8000,
        vat: 600,
        total: 10100,
        "changeRequest.status": "accepted",
      }),
    );
    expect(t.refunder.forChange).toHaveBeenCalledWith(expect.anything(), 4300);
    expect(t.notifier.orderChanged).toHaveBeenCalledWith(expect.anything(), {
      seller: [
        "Omotola Adewale accepted your change",
        "Order #001 is now NGN 10,100.00. Confirm it to start preparing.",
      ],
    });
  });

  it("saves the new quantities when the order is a real Mongoose document", async () => {
    const OrderModel = model("OrderChangeSpec", OrderSchema);
    const doc = new OrderModel(
      orderDoc({
        changePending: true,
        changeRequest: {
          ...pendingChange,
          lines: [{ index: 0, name: "MMG Homme Perfume", from: 2, to: 1 }],
        },
      }),
    );
    const t = setup(doc as unknown as Record<string, unknown>);
    await t.service.accept(CUSTOMER, ID, NOW);
    const [, update] = t.orderModel.findOneAndUpdate.mock.calls[0] as [
      unknown,
      { $set: { items: unknown[] } },
    ];
    expect(update.$set.items).toEqual([
      like({ name: "MMG Homme Perfume", quantity: 1, lineTotal: 4000 }),
      like({ name: "La flame cologne", quantity: 1, lineTotal: 4000 }),
    ]);
  });

  it("gives the shop at least an hour to confirm after the change", async () => {
    const t = setup(
      orderDoc({ changePending: true, changeRequest: pendingChange }),
    );
    const order = await t.service.accept(CUSTOMER, ID, NOW);
    expect(order.confirmDeadline).toEqual(
      new Date(NOW.getTime() + 60 * 60_000),
    );
  });

  it("refuses when there is no change to answer", async () => {
    const t = setup(orderDoc());
    await expect(t.service.accept(CUSTOMER, ID, NOW)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it("says so when the change was answered in the meantime", async () => {
    const t = setup(
      orderDoc({ changePending: true, changeRequest: pendingChange }),
      {
        raced: true,
      },
    );
    await expect(t.service.accept(CUSTOMER, ID, NOW)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(t.refunder.forChange).not.toHaveBeenCalled();
  });
});

describe("OrderChangeService.reject", () => {
  it("cancels with a full refund that doesn't count against the shop", async () => {
    const t = setup(
      orderDoc({ changePending: true, changeRequest: pendingChange }),
    );
    const order = await t.service.reject(CUSTOMER, ID, NOW);
    expect(order.status).toBe("cancelled");
    expect(order.cancellation).toEqual(
      expect.objectContaining({ by: "customer", cause: "change_rejected" }),
    );
    expect(order["changeRequest.status"]).toBe("rejected");
    expect(t.refunder.full).toHaveBeenCalled();
    expect(t.notifier.orderChanged).toHaveBeenCalledWith(expect.anything(), {
      seller: [
        "Order #001 was cancelled",
        "Omotola Adewale didn’t accept your change, so the order was cancelled and refunded.",
      ],
    });
  });
});

describe("OrderChangeService.applyDue", () => {
  it("applies changes nobody answered within the hour", async () => {
    const due = orderDoc({ changePending: true, changeRequest: pendingChange });
    const t = setup(null, { due: [due] });
    const later = new Date(NOW.getTime() + CHANGE_WINDOW_MS + 1000);
    expect(await t.service.applyDue(later)).toBe(1);
    expect(t.orderModel.find).toHaveBeenCalledWith({
      status: "new",
      changePending: true,
      "changeRequest.deadline": { $lte: later },
    });
    expect(t.refunder.forChange).toHaveBeenCalledWith(expect.anything(), 4300);
    expect(t.notifier.orderChanged).toHaveBeenCalledWith(expect.anything(), {
      customer: [
        "Order #001 was changed",
        "You didn’t answer in time, so the change applied. NGN 4,300.00 is on its way back to you.",
      ],
      seller: [
        "Your change to order #001 applied",
        "Omotola Adewale didn’t answer in time. Confirm the order to start preparing.",
      ],
    });
  });
});
