import { NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { OrderDraftService } from "./order-draft.service";
import { PAY_LINK_LIFETIME_MS } from "./order-pay-link";

const merchantId = String(new Types.ObjectId());
const spotId = String(new Types.ObjectId());
const productId = String(new Types.ObjectId());
const draftId = new Types.ObjectId();

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

const quote = (withChoice: boolean) => ({
  merchant: {},
  priced: [
    {
      productId,
      name: "Fresh Milk 1L",
      quantity: 2,
      unitPrice: 2500,
      lineTotal: 5000,
      valueIds: [],
    },
  ],
  picked: withChoice ? { spotId, fee: 0 } : null,
  spotId,
  totals: {
    subtotal: 5000,
    vatRate: 0.075,
    vat: 375,
    deliveryFee: 0,
    total: 5375,
  },
});

const dto = (fulfilment?: Record<string, unknown>) => ({
  customerName: "Ada",
  customerPhone: "+2348000000101",
  items: [{ productId, quantity: 2 }],
  fulfilment: fulfilment as never,
});

function setup(
  opts: { draft?: Record<string, unknown> | null; paid?: boolean } = {},
) {
  const draft =
    opts.draft === undefined
      ? {
          _id: draftId,
          merchantId,
          sequence: 3,
          status: "draft",
          spotId,
          items: [],
          fulfilment: { deliveredBy: null },
          changePending: false,
          payLink: { customerChooses: true },
        }
      : opts.draft;
  const created: Record<string, unknown>[] = [];
  const orderModel = {
    create: jest.fn((doc: Record<string, unknown>) => {
      created.push(doc);
      return Promise.resolve({ _id: draftId, ...doc });
    }),
    findOne: jest.fn(() => ({ ...exec(draft), select: () => exec(draft) })),
    findOneAndUpdate: jest.fn(
      (_filter: unknown, update: { $set?: Record<string, unknown> }) =>
        exec(opts.paid ? null : { ...draft, ...update.$set }),
    ),
  };
  const checkoutModel = { updateMany: jest.fn(() => Promise.resolve({})) };
  const checkout = {
    quote: jest.fn((cart: { fulfilment?: unknown }) =>
      Promise.resolve(quote(Boolean(cart.fulfilment))),
    ),
  };
  const notifier = { text: jest.fn(() => Promise.resolve(true)) };
  const service = new OrderDraftService(
    orderModel as never,
    { findOneAndUpdate: jest.fn(() => Promise.resolve({ seq: 3 })) } as never,
    checkoutModel as never,
    {
      find: jest.fn(() => ({ select: () => ({ lean: () => exec([]) }) })),
    } as never,
    {
      findById: () => ({
        select: () => ({ lean: () => exec({ businessName: "Aliyah Stores" }) }),
      }),
    } as never,
    checkout as never,
    notifier as never,
  );
  return { service, orderModel, checkoutModel, checkout, created, notifier };
}

describe("OrderDraftService.create", () => {
  it("texts the customer the payment link", async () => {
    const { service, notifier } = setup();
    const sent = await service.create(merchantId, dto());
    await new Promise((resolve) => setImmediate(resolve));
    expect(notifier.text).toHaveBeenCalledWith(
      "+2348000000101",
      expect.stringMatching(/^Order #003 from Aliyah Stores: NGN 5,375/),
    );
    expect(notifier.text).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining(sent.url),
    );
  });

  it("makes a numbered draft with a 24-hour link for the customer to choose", async () => {
    const { service, created } = setup();
    const before = Date.now();
    const result = await service.create(merchantId, dto());
    const [order] = created as Array<{
      payLink: { expiresAt: Date };
      payLinkToken: string;
    }>;
    expect(order).toMatchObject({
      status: "draft",
      source: "seller",
      sequence: 3,
      customerPhone: "+2348000000101",
      total: 5375,
      payLink: { customerChooses: true },
    });
    expect(order.payLink.expiresAt.getTime() - before).toBeGreaterThanOrEqual(
      PAY_LINK_LIFETIME_MS - 1000,
    );
    expect(result.url).toContain(`/order-link/${order.payLinkToken}`);
    expect(result.number).toBe("#003");
  });

  it("keeps the seller's pickup when they set it", async () => {
    const { service, created } = setup();
    await service.create(merchantId, dto({ mode: "pickup", spotId }));
    expect(created[0]).toMatchObject({
      fulfilment: { mode: "pickup" },
      payLink: { customerChooses: false },
    });
  });
});

describe("OrderDraftService.update", () => {
  it("sends a fresh link and ends checkouts on the old one", async () => {
    const { service, orderModel, checkoutModel } = setup();
    const result = await service.update(merchantId, String(draftId), dto());
    const [, update] = orderModel.findOneAndUpdate.mock.calls[0] as unknown as [
      unknown,
      { $set: { payLinkToken: string } },
    ];
    expect(result.url).toContain(update.$set.payLinkToken);
    expect(checkoutModel.updateMany).toHaveBeenCalledWith(
      { draftOrderId: draftId, status: { $in: ["pending", "failed"] } },
      expect.anything(),
    );
  });

  it("refuses once the customer has paid", async () => {
    const { service } = setup({ paid: true });
    await expect(
      service.update(merchantId, String(draftId), dto()),
    ).rejects.toThrow("already been paid");
  });

  it("refuses a draft that isn't open", async () => {
    const { service } = setup({ draft: null });
    await expect(
      service.update(merchantId, String(draftId), dto()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("OrderDraftService.archive", () => {
  it("archives the draft and stops its checkouts", async () => {
    const { service, orderModel, checkoutModel } = setup();
    expect(await service.archive(merchantId, String(draftId))).toEqual({
      id: String(draftId),
      status: "archived",
    });
    const [filter, update] = orderModel.findOneAndUpdate.mock
      .calls[0] as unknown as [unknown, { $set: Record<string, unknown> }];
    expect(filter).toEqual({ _id: draftId, status: "draft" });
    expect(update.$set.status).toBe("archived");
    expect(checkoutModel.updateMany).toHaveBeenCalled();
  });
});

describe("OrderDraftService.view", () => {
  it("turns away a malformed token without a lookup", async () => {
    const { service, orderModel } = setup();
    await expect(service.view("nope")).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(orderModel.findOne).not.toHaveBeenCalled();
  });
});
