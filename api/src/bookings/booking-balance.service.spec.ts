import { BadRequestException, ConflictException } from "@nestjs/common";
import { Types } from "mongoose";
import {
  BALANCE_REFERENCE_PREFIX,
  BookingBalanceService,
} from "./booking-balance.service";

const bookingId = new Types.ObjectId();
const merchantId = new Types.ObjectId();
const customerUserId = new Types.ObjectId();
const now = new Date("2026-11-19T14:10:00Z");

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function booking(extra: Record<string, unknown> = {}): any {
  return {
    _id: bookingId,
    merchantId,
    customerUserId,
    customerName: "Omotola",
    sequence: 63,
    status: "in_progress",
    services: [{ name: "Braids" }, { name: "Pedicure" }],
    total: 40_000,
    deposit: 10_000,
    depositPaidAt: new Date("2026-11-16T09:29:00Z"),
    balancePayments: [],
    balanceAttempts: [],
    ...extra,
  };
}

/** Applies $set/$push/$unset the way Mongo would, for the returned booking. */
function apply(found: any, update: any) {
  const next = { ...found, ...(update.$set ?? {}) };
  Object.entries(update.$push ?? {}).forEach(([key, value]) => {
    next[key] = [...(found[key] ?? []), value];
  });
  Object.keys(update.$unset ?? {}).forEach((key) => {
    delete next[key];
  });
  return next;
}

function setup(found: any = booking(), opts: { moved?: boolean } = {}) {
  let current = found;
  const updates: Array<{ filter: any; update: any }> = [];
  const bookingModel = {
    findOne: jest.fn(() => exec(current)),
    findById: jest.fn(() => exec(current)),
    findOneAndUpdate: jest.fn((filter: any, update: any) => {
      updates.push({ filter, update });
      if (opts.moved === false) return exec(null);
      current = apply(current, update);
      return exec(current);
    }),
    updateOne: jest.fn((filter: any, update: any) => {
      updates.push({ filter, update });
      current = apply(current, update);
      return exec({});
    }),
  };
  const sales = {
    reserveOrderCollection: jest.fn(() => Promise.resolve("2026-11-19")),
    releaseOrderCollection: jest.fn(() => Promise.resolve()),
    recordBookingBalanceSale: jest.fn(() =>
      Promise.resolve({ _id: new Types.ObjectId() }),
    ),
    paystackEmailFor: jest.fn(() => "c@firespot.co"),
  };
  const paystack = {
    initializeTransaction: jest.fn(() =>
      Promise.resolve({ authorizationUrl: "https://checkout/x" }),
    ),
  };
  const customer = { fullPhoneNumber: "+234800", businessName: "Firespor" };
  const userModel = {
    findById: () => ({
      select: () => ({ ...exec(customer), lean: () => exec(customer) }),
    }),
  };
  const notifier = { bookingChanged: jest.fn(() => Promise.resolve()) };
  const service = new BookingBalanceService(
    bookingModel as any,
    userModel as any,
    sales as any,
    paystack as any,
    notifier as any,
  );
  const shop: any = {
    merchant: { _id: merchantId, paystackSubaccountCode: "ACCT_1" },
    canPayOnline: true,
  };
  return { service, bookingModel, updates, sales, paystack, shop, notifier };
}

describe("BookingBalanceService.request", () => {
  it("asks the customer for the balance, or part of it", async () => {
    const { service, updates } = setup();

    const asked = await service.request(bookingId, 20_000, now);

    expect(asked.balanceRequest).toEqual({ amount: 20_000, requestedAt: now });
    expect(updates[0].filter).toMatchObject({ status: "in_progress" });
  });

  it("won't ask for more than is left", async () => {
    const { service } = setup();

    await expect(service.request(bookingId, 30_001, now)).rejects.toThrow(
      BadRequestException,
    );
  });

  it("only asks once the customer is checked in", async () => {
    const { service } = setup(booking({ status: "confirmed" }));

    await expect(service.request(bookingId, 30_000, now)).rejects.toThrow(
      ConflictException,
    );
  });
});

describe("BookingBalanceService.pay", () => {
  const asked = booking({
    balanceRequest: { amount: 30_000, requestedAt: now },
  });

  it("opens a Paystack checkout for the amount asked, split to the shop", async () => {
    const { service, paystack, sales, updates, shop } = setup(asked);

    const result = await service.pay(asked, shop, String(customerUserId));

    expect(result).toEqual({
      status: "redirect",
      authorizationUrl: "https://checkout/x",
    });
    expect(sales.reserveOrderCollection).toHaveBeenCalledWith(
      String(merchantId),
      30_000,
    );
    const reference = updates[0].update.$set["balanceRequest.reference"];
    expect(reference.startsWith(BALANCE_REFERENCE_PREFIX)).toBe(true);
    expect(updates[0].update.$push.balanceAttempts).toEqual({
      reference,
      amount: 30_000,
      capReservationDay: "2026-11-19",
      capStatus: "active",
    });
    expect(paystack.initializeTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 3_000_000,
        reference,
        subaccount: "ACCT_1",
        bearer: "subaccount",
      }),
    );
  });

  it("sends the customer back to a checkout already open", async () => {
    const open = booking({
      balanceRequest: {
        amount: 30_000,
        requestedAt: now,
        reference: "BKB-1",
        authorizationUrl: "https://checkout/old",
      },
    });
    const { service, paystack, shop } = setup(open);

    const result = await service.pay(open, shop, String(customerUserId));

    expect(result.authorizationUrl).toBe("https://checkout/old");
    expect(paystack.initializeTransaction).not.toHaveBeenCalled();
  });

  it("has nothing to pay until the shop asks", async () => {
    const { service, shop } = setup();

    await expect(
      service.pay(booking(), shop, String(customerUserId)),
    ).rejects.toThrow(ConflictException);
  });

  it("gives back the hold when the shop changed the request meanwhile", async () => {
    const { service, sales, shop } = setup(asked, { moved: false });

    await expect(
      service.pay(asked, shop, String(customerUserId)),
    ).rejects.toThrow(ConflictException);
    expect(sales.releaseOrderCollection).toHaveBeenCalledWith(
      merchantId,
      "2026-11-19",
      30_000,
    );
  });
});

describe("BookingBalanceService.confirmPaystack", () => {
  const paying = booking({
    balanceRequest: { amount: 30_000, requestedAt: now, reference: "BKB-1" },
    balanceAttempts: [
      {
        reference: "BKB-1",
        amount: 30_000,
        capReservationDay: "2026-11-19",
        capStatus: "active",
      },
    ],
  });
  const paid = {
    status: "success",
    reference: "BKB-1",
    amount: 3_000_000,
    currency: "NGN",
    channel: "card",
    fees: 50_000,
    id: 77,
    paid_at: now.toISOString(),
  };

  it("records the payment, writes its sale and marks the visit done when paid in full", async () => {
    const { service, sales, updates } = setup(paying);

    const done = await service.confirmPaystack("BKB-1", paid);

    expect(updates[0].filter).toMatchObject({
      _id: bookingId,
      "balancePayments.reference": { $ne: "BKB-1" },
    });
    expect(updates[0].update.$push.balancePayments).toMatchObject({
      amount: 30_000,
      method: "paystack",
      reference: "BKB-1",
      paidAt: now,
    });
    expect(sales.recordBookingBalanceSale).toHaveBeenCalledWith(
      expect.objectContaining({
        id: bookingId,
        reference: "BKB-1",
        method: "paystack",
        total: 30_000,
        paystackFee: 500,
        channel: "card",
      }),
    );
    expect(sales.releaseOrderCollection).toHaveBeenCalledWith(
      merchantId,
      "2026-11-19",
      30_000,
    );
    expect(done?.status).toBe("done");
    expect(done?.doneAt).toEqual(expect.any(Date));
  });

  it("tells open screens the balance was paid", async () => {
    const { service, notifier } = setup(paying);

    await service.confirmPaystack("BKB-1", paid);

    expect(notifier.bookingChanged).toHaveBeenCalledWith(
      expect.objectContaining({ status: "done" }),
      {
        customer: [
          expect.stringMatching(/^Booking .*is done$/),
          "Thanks for visiting Firespor. Your receipt is in Activity.",
        ],
      },
    );
  });

  it("keeps the visit going after a part payment", async () => {
    const part = booking({
      balanceRequest: { amount: 10_000, requestedAt: now, reference: "BKB-1" },
      balanceAttempts: [
        { reference: "BKB-1", amount: 10_000, capStatus: "active" },
      ],
    });
    const { service } = setup(part);

    const after = await service.confirmPaystack("BKB-1", {
      ...paid,
      amount: 1_000_000,
    });

    expect(after?.status).toBe("in_progress");
    expect(after?.balanceRequest).toBeUndefined();
  });

  it("ignores a payment that doesn't match its checkout", async () => {
    const { service, updates } = setup(paying);

    await service.confirmPaystack("BKB-1", { ...paid, amount: 100 });

    expect(updates).toHaveLength(0);
  });

  it("records each payment once", async () => {
    const again = {
      ...paying,
      balancePayments: [
        { amount: 30_000, method: "paystack", reference: "BKB-1", paidAt: now },
      ],
    };
    const { service, sales } = setup(again);

    await service.confirmPaystack("BKB-1", paid);

    expect(sales.recordBookingBalanceSale).not.toHaveBeenCalled();
  });
});

describe("BookingBalanceService.recordCash", () => {
  it("records cash the shop took and finishes the visit", async () => {
    const { service, sales, updates } = setup(
      booking({ balanceRequest: { amount: 30_000, requestedAt: now } }),
    );

    const done = await service.recordCash(bookingId, now);

    const payment = updates[0].update.$push.balancePayments;
    expect(payment).toMatchObject({ amount: 30_000, method: "cash" });
    expect(payment.reference).toMatch(/^BKC-/);
    expect(sales.recordBookingBalanceSale).toHaveBeenCalledWith(
      expect.objectContaining({ method: "cash", total: 30_000 }),
    );
    expect(done.status).toBe("done");
  });

  it("needs the shop to say how much first", async () => {
    const { service } = setup();

    await expect(service.recordCash(bookingId, now)).rejects.toThrow(
      ConflictException,
    );
  });
});

describe("BookingBalanceService.settlePending", () => {
  const pending = booking({
    balanceRequest: { amount: 30_000, requestedAt: now, reference: "BKB-1" },
    balanceAttempts: [
      { reference: "BKB-1", amount: 30_000, capStatus: "active" },
    ],
  });

  it("asks Paystack about an open checkout and records it when paid", async () => {
    const { service, paystack, sales } = setup(pending);
    (paystack as any).verifyTransaction = jest.fn(() =>
      Promise.resolve({
        status: "success",
        reference: "BKB-1",
        amount: 3_000_000,
        currency: "NGN",
        channel: "card",
        fees: 0,
      }),
    );

    const after = await service.settlePending(pending, now);

    expect((paystack as any).verifyTransaction).toHaveBeenCalledWith("BKB-1");
    expect(sales.recordBookingBalanceSale).toHaveBeenCalled();
    expect(after.status).toBe("done");
  });

  it("leaves a booking with no open checkout alone", async () => {
    const { service, bookingModel } = setup();

    await service.settlePending(booking(), now);

    expect(bookingModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("asks at most every few seconds", async () => {
    const { service, paystack } = setup(pending, { moved: false });
    (paystack as any).verifyTransaction = jest.fn();

    await service.settlePending(pending, now);

    expect((paystack as any).verifyTransaction).not.toHaveBeenCalled();
  });
});
