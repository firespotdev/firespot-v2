import { BadRequestException, ConflictException } from "@nestjs/common";
import { Types } from "mongoose";
import { OrderHandoverService } from "./order-handover.service";
import { SellerOrdersService } from "./seller-orders.service";

const merchantId = new Types.ObjectId();
const spotId = new Types.ObjectId();
const productId = new Types.ObjectId();
const riderId = new Types.ObjectId();
const MERCHANT = String(merchantId);

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const chain = <T>(value: T) => ({
  select: () => ({
    lean: () => exec(value),
    exec: () => Promise.resolve(value),
  }),
  lean: () => exec(value),
  exec: () => Promise.resolve(value),
});

type Doc = Record<string, unknown> & {
  toObject: () => Record<string, unknown>;
};

function orderDoc(overrides: Record<string, unknown> = {}): Doc {
  const data: Record<string, unknown> = {
    _id: new Types.ObjectId(),
    merchantId,
    sequence: 1,
    spotId,
    customerUserId: new Types.ObjectId(),
    customerName: "Omotola",
    customerPhone: "+2348000000000",
    items: [
      {
        productId,
        name: "Spritz",
        quantity: 2,
        unitPrice: 6000,
        lineTotal: 12000,
      },
    ],
    fulfilment: {
      mode: "delivery",
      deliveredBy: null,
      areaName: "Victoria Island",
      address: "32 Ajose Adeogun",
    },
    status: "new",
    changePending: false,
    subtotal: 12000,
    vatRate: 0.075,
    vat: 900,
    deliveryFee: 1500,
    total: 14400,
    paystackFee: 316,
    wrongPinTries: 0,
    pin: "1234",
    handoverToken: "secret-token",
    timeline: [],
    ...overrides,
  };
  return { ...data, toObject: () => data };
}

function setup(order: Doc, opts: { stockOk?: boolean; raced?: boolean } = {}) {
  let current = order;
  const orderModel = {
    findOne: jest.fn(() => exec(current)),
    findById: jest.fn(() => chain(current)),
    findOneAndUpdate: jest.fn(
      (
        filter: { status?: unknown },
        update: { $set: Record<string, unknown> },
      ) => {
        if (opts.raced) return exec(null);
        const set = update.$set;
        const fulfilment = { ...(current.fulfilment as object) } as Record<
          string,
          unknown
        >;
        for (const [key, value] of Object.entries(set)) {
          if (key.startsWith("fulfilment.")) fulfilment[key.slice(11)] = value;
        }
        current = orderDoc({ ...current.toObject(), ...set, fulfilment });
        return exec(current);
      },
    ),
    updateOne: jest.fn(() => Promise.resolve({})),
    countDocuments: jest.fn(() => Promise.resolve(0)),
    aggregate: jest.fn(() => exec([])),
  };
  const productModel = {
    updateOne: jest.fn(() =>
      Promise.resolve({ modifiedCount: opts.stockOk === false ? 0 : 1 }),
    ),
  };
  const riderModel = {
    findOne: jest.fn(() =>
      chain({ _id: riderId, name: "Tunde Bello", phone: "+2348023456789" }),
    ),
  };
  const spotModel = {
    find: jest.fn(() => chain([{ _id: spotId, name: "Wuse" }])),
  };
  const saleModel = { countDocuments: jest.fn(() => Promise.resolve(2)) };
  const userModel = {
    findById: jest.fn(() => chain({ businessName: "Aliyah Stores" })),
  };
  const notifier = {
    emit: jest.fn(),
    orderChanged: jest.fn(() => Promise.resolve()),
  };
  const service = new SellerOrdersService(
    orderModel as never,
    riderModel as never,
    productModel as never,
    spotModel as never,
    saleModel as never,
    userModel as never,
    notifier as never,
  );
  const completion = { finish: jest.fn(() => Promise.resolve()) };
  const cloudinary = {
    uploadEvidence: jest.fn(() =>
      Promise.resolve({ url: "https://img/photo.jpg", publicId: "p" }),
    ),
  };
  const handover = new OrderHandoverService(
    orderModel as never,
    service,
    completion as never,
    cloudinary as never,
  );
  return {
    service,
    handover,
    orderModel,
    productModel,
    notifier,
    completion,
    cloudinary,
  };
}

describe("SellerOrdersService.confirm", () => {
  it("holds the stock, moves the order to Preparing and tells the customer", async () => {
    const { service, productModel, notifier } = setup(orderDoc());
    const view = await service.confirm(
      MERCHANT,
      String(Types.ObjectId.createFromTime(1)),
    );
    expect(view.status).toBe("preparing");
    expect(productModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: productId }),
      { $inc: { "stock.$.quantity": -2 } },
    );
    expect(notifier.orderChanged).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        customer: [
          "Order #001 confirmed",
          "Aliyah Stores is preparing your order.",
        ],
      }),
    );
    expect(view.payout.net).toBe(14012);
    expect(view.customer.visits).toBe(2);
  });

  it("refuses when the stock has run out", async () => {
    const { service } = setup(orderDoc(), { stockOk: false });
    await expect(
      service.confirm(MERCHANT, String(new Types.ObjectId())),
    ).rejects.toThrow("Some items are no longer in stock here");
  });

  it("puts the stock back if someone else changed the order first", async () => {
    const { service, productModel } = setup(orderDoc(), { raced: true });
    await expect(
      service.confirm(MERCHANT, String(new Types.ObjectId())),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(productModel.updateOne).toHaveBeenLastCalledWith(expect.anything(), {
      $inc: { "stock.$.quantity": 2 },
    });
  });

  it("won't confirm an order that is already preparing, and holds no stock", async () => {
    const { service, productModel } = setup(orderDoc({ status: "preparing" }));
    await expect(
      service.confirm(MERCHANT, String(new Types.ObjectId())),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(productModel.updateOne).not.toHaveBeenCalled();
  });
});

describe("SellerOrdersService delivery steps", () => {
  it("needs Delivery via before a delivery order can be ready", async () => {
    const { service } = setup(orderDoc({ status: "preparing" }));
    await expect(
      service.markReady(MERCHANT, String(new Types.ObjectId())),
    ).rejects.toThrow("Choose who is delivering first");
  });

  it("saves a rider, then Ready, then sends it out with the rider's number", async () => {
    const { service, notifier } = setup(orderDoc({ status: "preparing" }));
    const id = String(new Types.ObjectId());
    const chosen = await service.chooseDelivery(MERCHANT, id, {
      by: "rider",
      riderId: String(riderId),
    });
    expect(chosen.fulfilment.rider).toEqual({
      name: "Tunde Bello",
      phone: "+2348023456789",
    });
    expect((await service.markReady(MERCHANT, id)).status).toBe("ready");
    const out = await service.sendOut(MERCHANT, id);
    expect(out.status).toBe("on_the_way");
    expect(notifier.orderChanged).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        customer: [
          "Order #001 is on the way",
          expect.stringContaining("Tunde Bello (+2348023456789)"),
        ],
        customerSms: expect.stringMatching(
          /^Your order #001 from Aliyah Stores is on the way with Tunde Bello, 0802 345 6789\. Have your order QR ready: http.*\/activity\/orders\/\w+\/qr$/,
        ) as unknown,
      }),
    );
  });

  it("won't set a rider on a pickup order", async () => {
    const { service } = setup(
      orderDoc({
        status: "preparing",
        fulfilment: { mode: "pickup", deliveredBy: null },
      }),
    );
    await expect(
      service.chooseDelivery(MERCHANT, String(new Types.ObjectId()), {
        by: "self",
      }),
    ).rejects.toThrow("This is a pickup order");
  });
});

describe("OrderHandoverService", () => {
  const onTheWay = () =>
    orderDoc({
      status: "on_the_way",
      fulfilment: { mode: "delivery", deliveredBy: "self" },
    });

  it("completes with the customer's QR and writes the sale", async () => {
    const { handover, completion } = setup(onTheWay());
    const view = await handover.handOver(
      MERCHANT,
      String(new Types.ObjectId()),
      {
        token: "secret-token",
      },
    );
    expect(view.status).toBe("completed");
    expect(completion.finish).toHaveBeenCalledTimes(1);
  });

  it("rejects another order's QR", async () => {
    const { handover, completion } = setup(onTheWay());
    await expect(
      handover.handOver(MERCHANT, String(new Types.ObjectId()), {
        token: "other",
      }),
    ).rejects.toThrow("This QR is for a different order");
    expect(completion.finish).not.toHaveBeenCalled();
  });

  it("counts a wrong PIN and says how many tries are left", async () => {
    const { handover, orderModel } = setup(onTheWay());
    await expect(
      handover.handOver(MERCHANT, String(new Types.ObjectId()), {
        pin: "0000",
      }),
    ).rejects.toMatchObject({
      response: { message: "Wrong PIN", triesLeft: 4 },
    });
    expect(orderModel.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: { wrongPinTries: 1, pinLockedUntil: null },
    });
  });

  it("refuses while PIN entry is locked", async () => {
    const { handover } = setup(
      orderDoc({
        status: "on_the_way",
        fulfilment: { mode: "delivery", deliveredBy: "self" },
        pinLockedUntil: new Date(Date.now() + 60_000),
      }),
    );
    await expect(
      handover.handOver(MERCHANT, String(new Types.ObjectId()), {
        pin: "1234",
      }),
    ).rejects.toMatchObject({ status: 429 });
  });

  it("completes with the right PIN", async () => {
    const { handover } = setup(onTheWay());
    const view = await handover.handOver(
      MERCHANT,
      String(new Types.ObjectId()),
      {
        pin: "1234",
      },
    );
    expect(view.status).toBe("completed");
    expect(view.handover).toMatchObject({ method: "pin" });
  });

  it("hands over without a PIN only with a photo", async () => {
    const { handover, cloudinary } = setup(onTheWay());
    const id = String(new Types.ObjectId());
    const dto = { reason: "phone_off" as const, collectorName: "Bayo" };
    await expect(
      handover.handOverWithoutPin(MERCHANT, id, dto),
    ).rejects.toThrow("Take a photo");
    const view = await handover.handOverWithoutPin(MERCHANT, id, dto, {
      buffer: Buffer.from("x"),
      size: 1,
      mimetype: "image/jpeg",
    } as Express.Multer.File);
    expect(cloudinary.uploadEvidence).toHaveBeenCalled();
    expect(view.handover).toMatchObject({
      method: "no_pin",
      noPin: {
        reason: "phone_off",
        collectorName: "Bayo",
        photoUrl: "https://img/photo.jpg",
      },
    });
  });
});
