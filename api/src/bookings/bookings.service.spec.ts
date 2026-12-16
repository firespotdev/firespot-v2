import { ConflictException } from "@nestjs/common";
import { Types } from "mongoose";
import { BookingsService } from "./bookings.service";

/** Where a shop is; BookingPlacesService has its own spec. */
const balance = {
  settlePending: jest.fn((booking: any) => Promise.resolve(booking)),
  pay: jest.fn(() =>
    Promise.resolve({ status: "redirect", authorizationUrl: "https://pay" }),
  ),
};
const places = {
  forShop: jest.fn(() => Promise.resolve({})),
  forShops: jest.fn(() => Promise.resolve(new Map())),
};

const merchantId = new Types.ObjectId();
const customerId = new Types.ObjectId();
const serviceId = new Types.ObjectId();
const startsAt = "2026-11-19T09:00:00.000Z";

const changes = {
  customerCancel: jest.fn((booking: any) =>
    Promise.resolve({ ...booking, status: "cancelled" }),
  ),
  customerChangeTime: jest.fn((booking: any) => Promise.resolve(booking)),
};

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

const braids = {
  _id: serviceId,
  name: "Knotless braids",
  price: 30_000,
  durationMinutes: 240,
  gapMinutes: 30,
  depositAmount: null,
};

function setup(
  opts: {
    deposit?: { amount: number; depositType: "FIXED" | "PERCENTAGE" };
    phone?: string | null;
    racing?: boolean;
    canPayOnline?: boolean;
  } = {},
) {
  const created: any[] = [];
  const bookingModel = {
    create: jest.fn((doc: any) => {
      const booking = {
        ...doc,
        _id: new Types.ObjectId(),
        createdAt: new Date(),
      };
      created.push(booking);
      return Promise.resolve(booking);
    }),
    deleteOne: jest.fn(() => exec({ deletedCount: 1 })),
  };
  const userModel = {
    findById: () => ({
      select: () =>
        exec({
          _id: customerId,
          fullName: "Ada",
          fullPhoneNumber: opts.phone === null ? undefined : "+2348011112222",
        }),
    }),
  };
  const shop = {
    merchant: {
      _id: merchantId,
      businessName: "Aliyah Bada Stores",
      paystackSubaccountCode: "ACCT_test",
    },
    setup: {
      deposit: opts.deposit ?? { amount: 25, depositType: "PERCENTAGE" },
    },
    timeZone: "Africa/Lagos",
    capacity: 1,
    staff: [],
    canPayOnline: opts.canPayOnline ?? true,
  };
  const assertOpen = jest.fn((_s, _v, _t, _p, options?: any) =>
    opts.racing && options?.asOf
      ? Promise.reject(new ConflictException("That time was just taken"))
      : Promise.resolve(),
  );
  const shops = {
    load: jest.fn(() => Promise.resolve(shop)),
    pick: jest.fn(() => Promise.resolve([braids])),
    person: jest.fn(() => null),
    assertOpen,
  };
  const payments = {
    send: jest.fn((booking: any) =>
      Promise.resolve({ ...booking, status: "requested", sequence: 1 }),
    ),
  };
  const service = new BookingsService(
    bookingModel as any,
    userModel as any,
    shops as any,
    payments as any,
    {} as any,
    {} as any,
    {} as any,
    places as any,
    balance as any,
    changes as any,
    {} as any,
  );
  return { service, bookingModel, payments, created, assertOpen };
}

const dto = {
  merchantId: String(merchantId),
  serviceIds: [String(serviceId)],
  startsAt,
};

describe("BookingsService.create", () => {
  it("holds the time for ten minutes with the deposit to pay", async () => {
    const { service, created, payments } = setup();
    const before = Date.now();
    const view = await service.create(String(customerId), dto);
    expect(view).toMatchObject({
      status: "held",
      total: 30_000,
      deposit: 7_500,
      balance: 22_500,
      startsAt: new Date(startsAt),
      endsAt: new Date("2026-11-19T13:00:00Z"),
    });
    expect(created[0].blockEndsAt).toEqual(new Date("2026-11-19T13:30:00Z"));
    expect(created[0].holdExpiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 10 * 60_000,
    );
    expect(payments.send).not.toHaveBeenCalled();
    expect(created[0].pin).toMatch(/^\d{4}$/);
    expect(created[0].checkInToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });

  it("sends the request at once when there's no deposit", async () => {
    const { service, payments } = setup({
      deposit: { amount: 0, depositType: "FIXED" },
    });
    const view = await service.create(String(customerId), dto);
    expect(payments.send).toHaveBeenCalled();
    expect(view).toMatchObject({ status: "requested", number: "BK01" });
  });

  it("gives up the hold when another customer held the time first", async () => {
    const { service, bookingModel } = setup({ racing: true });
    await expect(service.create(String(customerId), dto)).rejects.toThrow(
      "That time was just taken",
    );
    expect(bookingModel.deleteOne).toHaveBeenCalled();
  });

  it("won't book a customer into their own shop", async () => {
    const { service } = setup();
    await expect(service.create(String(merchantId), dto)).rejects.toThrow(
      "You can't book your own shop",
    );
  });

  it("needs the customer's phone number", async () => {
    const { service } = setup({ phone: null });
    await expect(service.create(String(customerId), dto)).rejects.toThrow(
      "Add your phone number to book",
    );
  });

  it("won't hold a time when the shop can't take the deposit", async () => {
    const { service, bookingModel } = setup({ canPayOnline: false });
    await expect(service.create(String(customerId), dto)).rejects.toThrow(
      "This shop can't take deposits right now",
    );
    expect(bookingModel.create).not.toHaveBeenCalled();
  });
});

describe("BookingsService answering a new time", () => {
  const bookingId = new Types.ObjectId();
  const booking: any = {
    _id: bookingId,
    merchantId,
    customerUserId: customerId,
    status: "suggested",
    startsAt: new Date(startsAt),
    services: [],
  };

  function answering() {
    const bookingModel = { findOne: jest.fn(() => exec(booking)) };
    const shops = {
      load: jest.fn(() => Promise.reject(new Error("offline"))),
      bookingSlots: jest.fn(() =>
        Promise.resolve({
          date: "2026-11-19",
          timeZone: "Africa/Lagos",
          slots: [],
        }),
      ),
    };
    const decisions = { answer: jest.fn(() => Promise.resolve(booking)) };
    const service = new BookingsService(
      bookingModel as any,
      {} as any,
      shops as any,
      {} as any,
      {} as any,
      {} as any,
      decisions as any,
      places as any,
      balance as any,
      changes as any,
      {} as any,
    );
    return { service, bookingModel, shops, decisions };
  }

  it("passes the time the customer picked to the answer", async () => {
    const { service, decisions } = answering();
    await service.answer(String(customerId), String(bookingId), {
      accept: true,
      startsAt: "2026-11-19T12:00:00.000Z",
    });
    expect(decisions.answer).toHaveBeenCalledWith(
      booking,
      true,
      expect.any(Date),
      new Date("2026-11-19T12:00:00.000Z"),
    );
  });

  it("only shows free times for the customer's own booking", async () => {
    const { service, bookingModel, shops } = answering();
    await service.slots(String(customerId), String(bookingId), "2026-11-19");
    expect(bookingModel.findOne).toHaveBeenCalledWith({
      _id: bookingId,
      customerUserId: customerId,
    });
    expect(shops.bookingSlots).toHaveBeenCalledWith(booking, "2026-11-19");
  });
});

describe("BookingsService changes by the customer", () => {
  it("cancels and moves only the customer's own booking", async () => {
    const booking: any = {
      _id: new Types.ObjectId(),
      merchantId,
      customerUserId: customerId,
      status: "confirmed",
      startsAt: new Date(startsAt),
      services: [],
    };
    const bookingModel = { findOne: jest.fn(() => exec(booking)) };
    const shops = { load: jest.fn(() => Promise.reject(new Error("offline"))) };
    const service = new BookingsService(
      bookingModel as any,
      {} as any,
      shops as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      places as any,
      balance as any,
      changes as any,
      {} as any,
    );

    const view = await service.cancel(String(customerId), String(booking._id));
    await service.changeTime(String(customerId), String(booking._id), {
      startsAt: "2026-11-21T09:00:00.000Z",
    });

    expect(view.status).toBe("cancelled");
    expect(bookingModel.findOne).toHaveBeenCalledWith({
      _id: booking._id,
      customerUserId: customerId,
    });
    expect(changes.customerChangeTime).toHaveBeenCalledWith(
      booking,
      new Date("2026-11-21T09:00:00.000Z"),
    );
  });
});

describe("BookingsService check-in codes", () => {
  const bookingId = new Types.ObjectId();
  const confirmed: any = {
    _id: bookingId,
    merchantId,
    customerUserId: customerId,
    status: "confirmed",
    startsAt: new Date(startsAt),
    endsAt: new Date(startsAt),
    depositPaidAt: new Date(),
    total: 30_000,
    deposit: 7_500,
    services: [],
    balancePayments: [],
  };

  function opening(found: any) {
    const saved = { ...found, pin: "1234", checkInToken: "t".repeat(32) };
    const bookingModel = {
      findOne: jest.fn(() => ({ select: () => exec(found) })),
      updateOne: jest.fn(() => exec({})),
      findById: jest.fn(() => ({ select: () => exec(saved) })),
    };
    const shops = { load: jest.fn(() => Promise.reject(new Error("offline"))) };
    const service = new BookingsService(
      bookingModel as any,
      {} as any,
      shops as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      places as any,
      balance as any,
      changes as any,
      {} as any,
    );
    return { service, bookingModel };
  }

  it("shows the customer the PIN and QR on a confirmed booking", async () => {
    const { service, bookingModel } = opening({
      ...confirmed,
      pin: "7314",
      checkInToken: "q".repeat(32),
    });

    const view = await service.get(String(customerId), String(bookingId));

    expect(view.checkIn?.pin).toBe("7314");
    expect(view.checkIn?.qrUrl).toContain(
      `/bookings/${String(bookingId)}/check-in?code=`,
    );
    expect(bookingModel.updateOne).not.toHaveBeenCalled();
  });

  it("gives a booking made before check-in codes existed its codes", async () => {
    const { service, bookingModel } = opening({ ...confirmed });

    const view = await service.get(String(customerId), String(bookingId));

    expect(bookingModel.updateOne).toHaveBeenCalledWith(
      { _id: bookingId, checkInToken: { $exists: false } },
      {
        $set: {
          pin: expect.stringMatching(/^\d{4}$/),
          checkInToken: expect.any(String),
        },
      },
    );
    expect(view.checkIn?.pin).toBe("1234");
  });
});

describe("BookingsService paying the balance", () => {
  const bookingId = new Types.ObjectId();
  const started: any = {
    _id: bookingId,
    merchantId,
    customerUserId: customerId,
    status: "in_progress",
    balanceRequest: { amount: 22_500, requestedAt: new Date() },
  };

  it("opens the shop's checkout for what it asked", async () => {
    const shop = { staff: [], canPayOnline: true, merchant: {} };
    const bookingModel = { findOne: jest.fn(() => exec(started)) };
    const shops = { load: jest.fn(() => Promise.resolve(shop)) };
    const service = new BookingsService(
      bookingModel as any,
      {} as any,
      shops as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      places as any,
      balance as any,
      changes as any,
      {} as any,
    );

    const result = await service.payBalance(
      String(customerId),
      String(bookingId),
      {},
    );

    expect(balance.pay).toHaveBeenCalledWith(
      started,
      shop,
      String(customerId),
      undefined,
    );
    expect(result.authorizationUrl).toBe("https://pay");
  });
});

describe("BookingsService paying a quote", () => {
  const quoted = (extra: Record<string, unknown> = {}) => ({
    _id: new Types.ObjectId(),
    merchantId,
    customerUserId: customerId,
    status: "quoted",
    deposit: 23_750,
    startsAt: new Date(Date.now() + 48 * 60 * 60_000),
    answerBy: new Date(Date.now() + 60 * 60_000),
    services: [
      {
        productId: serviceId,
        name: "Bridal hair",
        price: 0,
        durationMinutes: 300,
        gapMinutes: 0,
      },
    ],
    quote: { total: 95_000 },
    ...extra,
  });

  const withBooking = (booking: any) => {
    const made = setup();
    (made.bookingModel as any).findOne = () => exec(booking);
    return made;
  };

  it("won't take a deposit on a quote that ran out", async () => {
    const { service } = withBooking(
      quoted({ answerBy: new Date(Date.now() - 1000) }),
    );
    await expect(
      service.pay(String(customerId), String(new Types.ObjectId()), {}),
    ).rejects.toThrow("This quote has expired");
  });

  it("checks the time is still free, using the quoted services", async () => {
    const booking = quoted();
    const { service, assertOpen } = withBooking(booking);
    assertOpen.mockImplementationOnce(() =>
      Promise.reject(new ConflictException("That time was just taken")),
    );
    await expect(
      service.pay(String(customerId), String(booking._id), {}),
    ).rejects.toThrow("That time was just taken");
    const [, services, at, person, options] = assertOpen.mock.calls[0] as any;
    expect(services[0]).toMatchObject({ _id: serviceId, durationMinutes: 300 });
    expect(at).toEqual(booking.startsAt);
    expect(person).toBeNull();
    expect(options).toEqual({ exceptBookingId: booking._id });
  });
});
