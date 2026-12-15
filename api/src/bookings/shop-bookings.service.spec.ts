import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { shopPlace } from "./booking-view";
import { ShopBookingsService } from "./shop-bookings.service";

const merchantId = new Types.ObjectId();
const bookingId = new Types.ObjectId();
const now = new Date("2026-11-16T10:00:00Z");

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(
  found: any = null,
  opts: { staff?: Array<{ key: string; name: string }>; busy?: any[] } = {},
) {
  const finds: any[] = [];
  const bookingModel = {
    find: jest.fn((filter: any) => {
      finds.push(filter);
      return {
        sort: () => ({ limit: () => exec([]) }),
        select: () => ({ lean: () => exec(opts.busy ?? []) }),
      };
    }),
    countDocuments: jest.fn(() => exec(2)),
    findOne: jest.fn(() => exec(found)),
  };
  const userModel = {
    findById: () => ({
      select: () => ({
        lean: () =>
          exec({
            businessName: "Firespor",
            mainAddress: {
              address: "12 Admiralty Way",
              city: "Lekki Phase 1",
              state: "Lagos",
            },
          }),
      }),
    }),
  };
  const shop = {
    timeZone: "Africa/Lagos",
    staff: opts.staff ?? [],
    merchant: { fullName: "Aliyah Bada" },
  };
  const shops = {
    load: jest.fn(() => Promise.resolve(shop)),
    bookingSlots: jest.fn(() => Promise.resolve({ slots: [] })),
  };
  // Where the shop is: its first spot, else its signup address (see BookingPlacesService).
  const places = {
    forShop: jest.fn((_id: string, main?: any) =>
      Promise.resolve(shopPlace(main)),
    ),
  };
  const moved = (status: string) =>
    jest.fn(() => Promise.resolve({ ...found, status }));
  const day = {
    checkIn: moved("in_progress"),
    extend: moved("in_progress"),
    markNoShow: moved("no_show"),
  };
  const notifier = { bookingChanged: jest.fn(() => Promise.resolve()) };
  const balance = {
    request: moved("in_progress"),
    recordCash: moved("done"),
  };
  const service = new ShopBookingsService(
    bookingModel as any,
    userModel as any,
    shops as any,
    {} as any,
    places as any,
    day as any,
    balance as any,
    notifier as any,
  );
  return {
    service,
    bookingModel,
    finds,
    shops,
    places,
    day,
    balance,
    notifier,
  };
}

describe("ShopBookingsService.list", () => {
  it.each([
    ["requests", { status: { $in: ["requested", "suggested"] } }],
    [
      "upcoming",
      {
        $or: [
          { status: "confirmed", endsAt: { $gt: now } },
          { status: "in_progress" },
        ],
      },
    ],
    [
      "completed",
      {
        $or: [
          { status: { $in: ["done", "no_show"] } },
          { status: "confirmed", endsAt: { $lte: now } },
        ],
      },
    ],
    ["cancelled", { status: { $in: ["declined", "unanswered"] } }],
  ] as const)("shows %s for this shop only", async (tab, filter) => {
    const { service, finds } = setup();
    const result = await service.list(String(merchantId), tab, now);
    expect(finds[0]).toEqual({ merchantId, ...filter });
    expect(result.counts).toEqual({
      requests: 2,
      upcoming: 2,
      completed: 2,
      cancelled: 2,
    });
  });
});

describe("ShopBookingsService.get", () => {
  it("never shows a hold the customer hasn't paid for", async () => {
    const { service, bookingModel } = setup(null);
    await expect(
      service.get(String(merchantId), String(bookingId)),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(bookingModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ merchantId, sequence: { $exists: true } }),
    );
  });
});

describe("ShopBookingsService.get details", () => {
  const requested = {
    _id: bookingId,
    merchantId,
    customerUserId: new Types.ObjectId(),
    customerPhone: "+2348000000101",
    sequence: 2,
    status: "requested",
    startsAt: new Date("2026-11-19T09:00:00Z"),
    endsAt: new Date("2026-11-19T13:00:00Z"),
    blockEndsAt: new Date("2026-11-19T13:30:00Z"),
    total: 30_000,
    deposit: 7_500,
    services: [],
  };

  it("tells the shop how often the customer booked and what else is on then", async () => {
    const { service, bookingModel } = setup(requested);
    bookingModel.countDocuments
      .mockReturnValueOnce(exec(2))
      .mockReturnValueOnce(exec(0));
    const view = await service.get(String(merchantId), String(bookingId));
    expect(view.customer.bookings).toBe(2);
    expect(view.calendar).toEqual({ clashes: 0 });
    expect(bookingModel.countDocuments).toHaveBeenNthCalledWith(1, {
      merchantId,
      customerUserId: requested.customerUserId,
      status: { $in: ["confirmed", "in_progress", "done"] },
      _id: { $ne: bookingId },
    });
    expect(bookingModel.countDocuments).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        merchantId,
        _id: { $ne: bookingId },
        startsAt: { $lt: requested.blockEndsAt },
        blockEndsAt: { $gt: requested.startsAt },
      }),
    );
  });

  it("names the shop's area and street for the map", async () => {
    const { service, places } = setup(requested);
    const view = await service.get(String(merchantId), String(bookingId));
    expect(places.forShop).toHaveBeenCalledWith(
      String(merchantId),
      expect.objectContaining({ city: "Lekki Phase 1" }),
    );
    expect(view.merchant).toMatchObject({
      area: "Lekki Phase 1",
      address: "12 Admiralty Way, Lekki Phase 1, Lagos",
    });
  });

  it("only checks the calendar while the shop still has to answer", async () => {
    const { service, bookingModel } = setup({
      ...requested,
      status: "confirmed",
    });
    const view = await service.get(String(merchantId), String(bookingId));
    expect(view.calendar).toBeNull();
    expect(bookingModel.countDocuments).toHaveBeenCalledTimes(1);
  });
});

describe("ShopBookingsService.slots", () => {
  it("asks for free times for the shop's own booking", async () => {
    const booking = { _id: bookingId, merchantId, services: [] };
    const { service, shops } = setup(booking);
    await service.slots(String(merchantId), String(bookingId), "2026-11-20");
    expect(shops.bookingSlots).toHaveBeenCalledWith(booking, "2026-11-20");
  });
});

describe("ShopBookingsService on the day", () => {
  const confirmed = {
    _id: bookingId,
    merchantId,
    customerUserId: new Types.ObjectId(),
    customerPhone: "+2348000000101",
    status: "confirmed",
    startsAt: new Date("2026-11-16T10:30:00Z"),
    endsAt: new Date("2026-11-16T14:30:00Z"),
    blockEndsAt: new Date("2026-11-16T15:00:00Z"),
    total: 40_000,
    deposit: 10_000,
    services: [],
    balancePayments: [],
  };
  const staff = [{ key: "ada", name: "Ada" }];

  it("checks in with the QR or PIN the shop was given", async () => {
    const { service, day } = setup(confirmed);

    const view = await service.checkIn(String(merchantId), String(bookingId), {
      pin: "7314",
    });

    expect(day.checkIn).toHaveBeenCalledWith(
      bookingId,
      { token: undefined, pin: "7314" },
      { attendee: undefined },
    );
    expect(view.status).toBe("in_progress");
  });

  it("tells open screens about each change on the day", async () => {
    const { service, notifier } = setup(confirmed);

    await service.checkIn(String(merchantId), String(bookingId), {
      pin: "7314",
    });
    await service.extend(String(merchantId), String(bookingId));

    expect(notifier.bookingChanged).toHaveBeenCalledTimes(2);
  });

  it("checks in without a PIN when the shop asks to", async () => {
    const { service, day } = setup(confirmed);

    await service.checkIn(String(merchantId), String(bookingId), {
      withoutPin: true,
    });

    expect(day.checkIn).toHaveBeenCalledWith(bookingId, "no_pin", {
      attendee: undefined,
    });
  });

  it("assigns a person who takes bookings", async () => {
    const { service, day } = setup(confirmed, { staff });

    await service.checkIn(String(merchantId), String(bookingId), {
      pin: "7314",
      attendeeKey: "ada",
    });

    expect(day.checkIn).toHaveBeenCalledWith(bookingId, expect.anything(), {
      attendee: { key: "ada", name: "Ada" },
    });
  });

  it("puts the owner down by first name when they attend", async () => {
    const { service, day } = setup(confirmed, { staff });

    await service.checkIn(String(merchantId), String(bookingId), {
      pin: "7314",
      attendeeKey: "me",
    });

    expect(day.checkIn).toHaveBeenCalledWith(bookingId, expect.anything(), {
      attendee: { key: "me", name: "Aliyah" },
    });
  });

  it("won't assign someone who doesn't take bookings", async () => {
    const { service } = setup(confirmed, { staff });

    await expect(
      service.checkIn(String(merchantId), String(bookingId), {
        pin: "7314",
        attendeeKey: "zainab",
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("offers who can attend when nobody is assigned and the shop has staff", async () => {
    const { service } = setup(confirmed, {
      staff,
      busy: [
        {
          staffKey: "ada",
          startsAt: new Date("2026-11-16T13:00:00Z"),
          blockEndsAt: new Date("2026-11-16T14:00:00Z"),
        },
      ],
    });

    const view = await service.get(String(merchantId), String(bookingId));

    expect(view.attendees?.map((choice) => choice.key)).toEqual(["ada", "me"]);
  });

  it("offers nobody when the shop has no staff, or someone is assigned", async () => {
    const alone = await setup(confirmed).service.get(
      String(merchantId),
      String(bookingId),
    );
    const assigned = await setup(
      { ...confirmed, staffKey: "ada", staffName: "Ada" },
      { staff },
    ).service.get(String(merchantId), String(bookingId));

    expect(alone.attendees).toBeNull();
    expect(assigned.attendees).toBeNull();
  });

  it("adds 30 minutes and marks a no-show through the day service", async () => {
    const { service, day } = setup(confirmed);

    await service.extend(String(merchantId), String(bookingId));
    const noShow = await service.noShow(String(merchantId), String(bookingId));

    expect(day.extend).toHaveBeenCalledWith(bookingId);
    expect(day.markNoShow).toHaveBeenCalledWith(bookingId);
    expect(noShow.status).toBe("no_show");
  });

  it("asks the customer for the balance and records cash", async () => {
    const { service, balance } = setup({ ...confirmed, status: "in_progress" });

    await service.collect(String(merchantId), String(bookingId), {
      amount: 30_000,
    });
    const done = await service.recordCash(
      String(merchantId),
      String(bookingId),
    );

    expect(balance.request).toHaveBeenCalledWith(bookingId, 30_000);
    expect(balance.recordCash).toHaveBeenCalledWith(bookingId);
    expect(done.status).toBe("done");
  });
});
