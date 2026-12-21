import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { shopPlace } from "./booking-view";
import { ShopBookingsService } from "./shop-bookings.service";

const merchantId = new Types.ObjectId();
const recordId = new Types.ObjectId();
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
  const overrun = { tellNext: jest.fn(() => Promise.resolve()) };
  const balance = {
    request: moved("in_progress"),
    recordCash: moved("done"),
  };
  const changes = {
    shopCancel: moved("cancelled"),
    refundKept: moved("cancelled"),
    answerTimeChange: moved("confirmed"),
    reassign: moved("confirmed"),
  };
  const refundModel = {
    findById: () => ({
      select: () => ({ lean: () => exec({ status: "processed" }) }),
    }),
  };
  const customerModel = {
    findOne: () => ({
      select: () => ({ lean: () => exec({ _id: recordId }) }),
    }),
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
    changes as any,
    refundModel as any,
    customerModel as any,
    {} as any,
    overrun as any,
  );
  return {
    service,
    overrun,
    bookingModel,
    customerModel,
    finds,
    shops,
    places,
    day,
    balance,
    notifier,
    changes,
  };
}

describe("ShopBookingsService.list", () => {
  it.each([
    [
      "requests",
      { status: { $in: ["requested", "suggested", "asked", "quoted"] } },
    ],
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
    ["cancelled", { status: { $in: ["declined", "unanswered", "cancelled"] } }],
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
      .mockReturnValueOnce(exec(1))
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
      3,
      expect.objectContaining({
        merchantId,
        _id: { $ne: bookingId },
        startsAt: { $lt: requested.blockEndsAt },
        blockEndsAt: { $gt: requested.startsAt },
      }),
    );
  });

  it("tells the shop how often the customer didn't show up", async () => {
    const { service, bookingModel } = setup({
      ...requested,
      status: "confirmed",
    });
    bookingModel.countDocuments
      .mockReturnValueOnce(exec(3))
      .mockReturnValueOnce(exec(1));
    const view = await service.get(String(merchantId), String(bookingId));
    expect(view.customer).toMatchObject({ bookings: 3, noShows: 1 });
    expect(bookingModel.countDocuments).toHaveBeenNthCalledWith(2, {
      merchantId,
      customerUserId: requested.customerUserId,
      status: "no_show",
      _id: { $ne: bookingId },
    });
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
    // Only the customer's own bookings and no-shows are counted.
    expect(bookingModel.countDocuments).toHaveBeenCalledTimes(2);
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

  it("tells the next customer when a visit runs over", async () => {
    const { service, overrun } = setup(confirmed);
    await service.extend(String(merchantId), String(bookingId));
    expect(overrun.tellNext).toHaveBeenCalledWith(
      expect.objectContaining({ status: "in_progress" }),
    );
  });

  it("sends the customer the balance link", async () => {
    const { service, notifier } = setup({
      ...confirmed,
      status: "in_progress",
    });
    await service.collect(String(merchantId), String(bookingId), {
      amount: 20_000,
    });
    expect(notifier.bookingChanged).toHaveBeenCalledWith(expect.anything(), {
      customer: [
        expect.stringMatching(/^Pay Firespor NGN 20,000/),
        expect.stringContaining("balance"),
      ],
      customerLink: expect.stringMatching(
        new RegExp(`/activity/bookings/${String(bookingId)}/balance$`),
      ) as unknown,
    });
  });

  it("doesn't text the same balance twice", async () => {
    const { service, notifier } = setup({
      ...confirmed,
      status: "in_progress",
      balanceRequest: { amount: 20_000, requestedAt: new Date() },
    });
    await service.collect(String(merchantId), String(bookingId), {
      amount: 20_000,
    });
    expect(notifier.bookingChanged).toHaveBeenCalledWith(
      expect.anything(),
      undefined,
    );
  });

  it("tells the customer they were marked a no-show", async () => {
    const { service, notifier } = setup({
      ...confirmed,
      deposit: 10_000,
      depositPaidAt: new Date(),
    });
    await service.noShow(String(merchantId), String(bookingId));
    expect(notifier.bookingChanged).toHaveBeenCalledWith(expect.anything(), {
      customer: [
        expect.stringContaining("marked as a no-show"),
        expect.stringMatching(/^Firespor keeps your NGN 10,000.* deposit/),
      ],
    });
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

describe("ShopBookingsService changes to a confirmed booking", () => {
  const confirmed = {
    _id: bookingId,
    merchantId,
    sequence: 1,
    status: "confirmed",
    startsAt: new Date("2026-11-19T09:00:00Z"),
    endsAt: new Date("2026-11-19T13:00:00Z"),
    deposit: 10_000,
    total: 40_000,
    services: [{ name: "Knotless braids", productId: new Types.ObjectId() }],
    customerPhone: "+2348000000101",
  };

  it("cancels with the shop's reason", async () => {
    const { service, changes } = setup(confirmed);

    await service.cancel(String(merchantId), String(bookingId), {
      reason: "not_available",
    });

    expect(changes.shopCancel).toHaveBeenCalledWith(
      expect.objectContaining({ _id: bookingId }),
      "not_available",
    );
  });

  it("gives the booking to anyone free, or to the owner as Me", async () => {
    const { service, changes } = setup(confirmed);

    await service.reassign(String(merchantId), String(bookingId), {
      attendeeKey: "anyone",
    });
    await service.reassign(String(merchantId), String(bookingId), {
      attendeeKey: "me",
    });

    expect(changes.reassign).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      null,
    );
    expect(changes.reassign).toHaveBeenNthCalledWith(2, expect.anything(), {
      key: "me",
      name: "Aliyah",
    });
  });

  it("shows a deposit refund with its status from the sale refund", async () => {
    const refunded = {
      ...confirmed,
      status: "cancelled",
      depositKept: true,
      depositRefund: {
        amount: 10_000,
        by: "shop",
        refundId: new Types.ObjectId(),
        requestedAt: new Date(),
      },
    };
    const { service } = setup(refunded);

    const view = await service.get(String(merchantId), String(bookingId));

    expect(view.depositRefund).toMatchObject({
      amount: 10_000,
      status: "processed",
    });
    expect(view.customer.recordId).toBe(String(recordId));
  });
});

describe("ShopBookingsService.forCustomer", () => {
  const userId = new Types.ObjectId();
  const withRecord = (record: any) => {
    const ctx = setup();
    (ctx.customerModel as any).findOne = jest.fn(() => ({
      select: () => ({ lean: () => exec(record) }),
    }));
    return ctx;
  };

  it("lists the bookings of the shop's customer who has a Firespot account", async () => {
    const { service, finds, customerModel } = withRecord({
      _id: recordId,
      userId,
    });
    const result = await service.forCustomer(
      String(merchantId),
      String(recordId),
    );
    expect(customerModel.findOne).toHaveBeenCalledWith({
      _id: recordId,
      merchantId,
    });
    expect(finds[0]).toMatchObject({ merchantId, customerUserId: userId });
    expect(finds[0].status.$in).not.toContain("pending_deposit");
    expect(result).toEqual({ bookings: [] });
  });

  it("has nothing to list for a customer without a Firespot account", async () => {
    const { service, finds } = withRecord({ _id: recordId });
    expect(
      await service.forCustomer(String(merchantId), String(recordId)),
    ).toEqual({
      bookings: [],
    });
    expect(finds).toHaveLength(0);
  });

  it("won't show another shop's customer", async () => {
    const { service } = withRecord(null);
    await expect(
      service.forCustomer(String(merchantId), String(recordId)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
