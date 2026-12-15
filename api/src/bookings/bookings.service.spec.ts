import { ConflictException } from "@nestjs/common";
import { Types } from "mongoose";
import { BookingsService } from "./bookings.service";

/** Where a shop is; BookingPlacesService has its own spec. */
const places = {
  forShop: jest.fn(() => Promise.resolve({})),
  forShops: jest.fn(() => Promise.resolve(new Map())),
};

const merchantId = new Types.ObjectId();
const customerId = new Types.ObjectId();
const serviceId = new Types.ObjectId();
const startsAt = "2026-11-19T09:00:00.000Z";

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
    merchant: { _id: merchantId, businessName: "Aliyah Bada Stores" },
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
