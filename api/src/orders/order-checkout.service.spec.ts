import { Types } from "mongoose";
import { OrderCheckoutService } from "./order-checkout.service";
import { withDefaults } from "./order-settings";

const merchantId = String(new Types.ObjectId());
const customerId = String(new Types.ObjectId());
const wuse = new Types.ObjectId();
const productId = new Types.ObjectId();
const checkoutId = new Types.ObjectId();

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const query = <T>(value: T) => ({
  select: () => ({
    lean: () => exec(value),
    exec: () => Promise.resolve(value),
  }),
  lean: () => exec(value),
  exec: () => Promise.resolve(value),
});

const merchant = {
  _id: new Types.ObjectId(merchantId),
  businessName: "Theatre of Dreams",
  merchantSlug: "tod001",
  paystackSubaccountCode: "ACCT_x",
  planTier: "PRO",
  planStatus: "active",
  kycCompletedAt: new Date(),
  paystackCollectionEnabled: true,
  paystackCollectionChannels: ["card", "bank_transfer", "ussd"],
};

const customer = {
  _id: new Types.ObjectId(customerId),
  fullName: "Ada",
  fullPhoneNumber: "+2348011112222",
  savedCards: [
    {
      _id: new Types.ObjectId(),
      authorizationCode: "AUTH_1",
      reusable: true,
      email: "ada@x.co",
    },
  ],
};

const settings = withDefaults({
  storePickup: true,
  selfDelivery: true,
  deliveryAreas: [{ id: "island", name: "Lagos Island", fee: 1500 }],
});

function setup(
  opts: {
    stock?: number;
    takesOrders?: boolean;
    checkout?: Record<string, unknown>;
    chargeOk?: boolean;
  } = {},
) {
  const saved: Record<string, unknown>[] = [];
  const checkout = {
    _id: checkoutId,
    merchantId: merchant._id,
    customerUserId: customer._id,
    status: "pending",
    total: 9025,
    items: [],
    fulfilment: { mode: "delivery" },
    expiresAt: new Date(Date.now() + 60_000),
    ...opts.checkout,
  };
  const checkoutModel = {
    create: jest.fn((doc: Record<string, unknown>) => {
      saved.push(doc);
      return Promise.resolve({ _id: checkoutId, ...doc });
    }),
    findOne: jest.fn(() => exec(checkout)),
    findById: jest.fn(() => exec(checkout)),
    findOneAndUpdate: jest.fn(
      (_f: unknown, update: { $set: Record<string, unknown> }) =>
        exec({ ...checkout, ...update.$set }),
    ),
    updateOne: jest.fn(() => Promise.resolve({})),
  };
  const product = {
    _id: productId,
    merchantId: merchant._id,
    name: "Sunset Spritz",
    price: 3500,
    isArchived: false,
    stock: [{ spotId: wuse, quantity: opts.stock ?? 5 }],
  };
  const userModel = {
    findById: jest.fn((id: Types.ObjectId | string) =>
      query(String(id) === merchantId ? merchant : customer),
    ),
  };
  const spotModel = {
    find: jest.fn(() =>
      query([
        {
          _id: wuse,
          name: "Wuse",
          address: "14 Aminu",
          isActive: true,
          isPrimary: true,
          pickupEnabled: true,
        },
      ]),
    ),
    findById: jest.fn(() => query({ name: "Wuse", address: "14 Aminu" })),
  };
  const productModel = { find: jest.fn(() => query([product])) };
  const orderModel = { findById: jest.fn(() => query(null)) };
  const settingsService = {
    get: jest.fn(() =>
      Promise.resolve(opts.takesOrders === false ? withDefaults({}) : settings),
    ),
  };
  const sales = {
    reserveOrderCollection: jest.fn(() => Promise.resolve("2026-12-09")),
    releaseOrderCollection: jest.fn(() => Promise.resolve()),
    paystackEmailFor: jest.fn(() => "2348011112222@firespot.co"),
  };
  const paystack = {
    initializeTransaction: jest.fn(() =>
      Promise.resolve({
        authorizationUrl: "https://checkout.paystack.com/x",
        accessCode: "x",
        reference: "r",
      }),
    ),
    chargeAuthorization: jest.fn(() =>
      Promise.resolve(
        opts.chargeOk === false
          ? { success: false, message: "Insufficient funds" }
          : { success: true },
      ),
    ),
    verifyTransaction: jest.fn(() =>
      Promise.resolve({
        id: 1,
        status: "success",
        amount: 902500,
        paidAt: "2026-12-09T10:00:00Z",
      }),
    ),
  };
  const payments = {
    confirmPayment: jest.fn(() =>
      Promise.resolve({ _id: new Types.ObjectId() }),
    ),
    failPayment: jest.fn(() => Promise.resolve()),
    releaseHold: jest.fn(() => Promise.resolve()),
  };
  const service = new OrderCheckoutService(
    checkoutModel as never,
    orderModel as never,
    productModel as never,
    spotModel as never,
    userModel as never,
    settingsService as never,
    sales as never,
    paystack as never,
    payments as never,
  );
  return { service, saved, checkoutModel, sales, paystack, payments };
}

const cart = (fulfilment: Record<string, unknown>, quantity = 2) => ({
  merchantId,
  items: [{ productId: String(productId), quantity }],
  fulfilment: fulfilment as never,
});

describe("OrderCheckoutService.create", () => {
  it("prices a delivery with VAT and the area fee, from the shopping location", async () => {
    const { service, saved } = setup();
    const view = await service.create(
      customerId,
      cart({ mode: "delivery", areaId: "island", address: " 1 Broad St " }),
    );
    expect(saved[0]).toMatchObject({
      spotId: wuse,
      customerPhone: "+2348011112222",
      subtotal: 7000,
      vat: 525,
      deliveryFee: 1500,
      total: 9025,
      fulfilment: {
        mode: "delivery",
        areaId: "island",
        areaName: "Lagos Island",
        address: "1 Broad St",
      },
    });
    expect(view).toMatchObject({
      total: 9025,
      itemCount: 2,
      merchant: { slug: "tod001" },
    });
  });

  it("prices a pickup with no fee", async () => {
    const { service, saved } = setup();
    await service.create(
      customerId,
      cart({ mode: "pickup", spotId: String(wuse) }),
    );
    expect(saved[0]).toMatchObject({ deliveryFee: 0, total: 7525 });
  });

  it("refuses items the location doesn't have enough of", async () => {
    const { service } = setup({ stock: 1 });
    await expect(
      service.create(
        customerId,
        cart({ mode: "pickup", spotId: String(wuse) }),
      ),
    ).rejects.toThrow("Sunset Spritz isn't in stock there");
  });

  it("refuses an area the shop doesn't deliver to", async () => {
    const { service } = setup();
    await expect(
      service.create(
        customerId,
        cart({ mode: "delivery", areaId: "mainland", address: "x" }),
      ),
    ).rejects.toThrow("This shop doesn't deliver there");
  });

  it("refuses a shop that isn't taking orders, and the shop's own owner", async () => {
    await expect(
      setup({ takesOrders: false }).service.create(
        customerId,
        cart({ mode: "pickup", spotId: String(wuse) }),
      ),
    ).rejects.toThrow("isn't taking orders");
    await expect(
      setup().service.create(
        merchantId,
        cart({ mode: "pickup", spotId: String(wuse) }),
      ),
    ).rejects.toThrow("your own shop");
  });
});

describe("OrderCheckoutService.pay", () => {
  it("starts Paystack with the shop's split and the capped Firespot fee", async () => {
    const { service, paystack, sales } = setup();
    const result = await service.pay(customerId, String(checkoutId), {});
    expect(result).toEqual({
      status: "redirect",
      authorizationUrl: "https://checkout.paystack.com/x",
    });
    expect(sales.reserveOrderCollection).toHaveBeenCalledWith(merchantId, 9025);
    expect(paystack.initializeTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 902500,
        subaccount: "ACCT_x",
        transactionCharge: 4513,
        bearer: "subaccount",
        callbackUrl: expect.stringContaining(
          `/checkout/status?id=${String(checkoutId)}`,
        ),
      }),
    );
  });

  it("sends the customer back to the Paystack page already open", async () => {
    const { service, paystack } = setup({
      checkout: {
        paystackReference: "CHK-OLD",
        authorizationUrl: "https://open",
      },
    });
    paystack.verifyTransaction.mockResolvedValueOnce({
      id: 1,
      status: "abandoned",
      amount: 0,
      paidAt: "",
    });
    expect(await service.pay(customerId, String(checkoutId), {})).toEqual({
      status: "redirect",
      authorizationUrl: "https://open",
    });
    expect(paystack.initializeTransaction).not.toHaveBeenCalled();
  });

  it("opens Paystack on the channel the customer picked", async () => {
    const { service, paystack } = setup();
    await service.pay(customerId, String(checkoutId), { channel: "ussd" });
    expect(paystack.initializeTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ channels: ["ussd"] }),
    );
  });

  it("refuses a channel the shop hasn't turned on", async () => {
    const { service, paystack } = setup();
    await expect(
      service.pay(customerId, String(checkoutId), { channel: "qr" }),
    ).rejects.toThrow("payment channel is not currently available");
    expect(paystack.initializeTransaction).not.toHaveBeenCalled();
  });

  it("starts a new Paystack page when the customer picks another channel", async () => {
    const { service, paystack } = setup({
      checkout: {
        paystackReference: "CHK-OLD",
        authorizationUrl: "https://open",
      },
    });
    paystack.verifyTransaction.mockResolvedValueOnce({
      id: 1,
      status: "abandoned",
      amount: 0,
      paidAt: "",
    });
    await service.pay(customerId, String(checkoutId), { channel: "card" });
    expect(paystack.initializeTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ channels: ["card"] }),
    );
  });

  it("charges a saved card and makes the order at once", async () => {
    const { service, payments } = setup();
    const result = await service.pay(customerId, String(checkoutId), {
      cardId: String(customer.savedCards[0]._id),
    });
    expect(result.status).toBe("paid");
    expect(payments.confirmPayment).toHaveBeenCalledWith(
      expect.stringMatching(/^CHK-/),
      expect.objectContaining({ status: "success", amount: 902500 }),
    );
  });

  it("fails the attempt when the card is declined", async () => {
    const { service, payments } = setup({ chargeOk: false });
    await expect(
      service.pay(customerId, String(checkoutId), {
        cardId: String(customer.savedCards[0]._id),
      }),
    ).rejects.toThrow("Insufficient funds");
    expect(payments.failPayment).toHaveBeenCalledWith(
      expect.stringMatching(/^CHK-/),
      "Insufficient funds",
    );
  });

  it("refuses an expired checkout", async () => {
    const { service } = setup({
      checkout: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(
      service.pay(customerId, String(checkoutId), {}),
    ).rejects.toThrow("expired");
  });
});

describe("OrderCheckoutService.get", () => {
  it("asks Paystack about a pending attempt and shows a decline at once", async () => {
    const { service, paystack, payments } = setup({
      checkout: { paystackReference: "CHK-NOW" },
    });
    paystack.verifyTransaction.mockResolvedValueOnce({
      id: 1,
      status: "failed",
      amount: 902500,
      paidAt: "",
    });
    await service.get(customerId, String(checkoutId));
    expect(payments.failPayment).toHaveBeenCalledWith(
      "CHK-NOW",
      expect.stringContaining("couldn’t be completed"),
    );
  });

  it("makes the order when Paystack says the attempt was paid", async () => {
    const { service, payments } = setup({
      checkout: { paystackReference: "CHK-NOW" },
    });
    await service.get(customerId, String(checkoutId));
    expect(payments.confirmPayment).toHaveBeenCalledWith(
      "CHK-NOW",
      expect.objectContaining({ status: "success" }),
    );
  });

  it("leaves a paid checkout alone", async () => {
    const { service, paystack } = setup({
      checkout: { paystackReference: "CHK-NOW", status: "paid" },
    });
    await service.get(customerId, String(checkoutId));
    expect(paystack.verifyTransaction).not.toHaveBeenCalled();
  });
});
