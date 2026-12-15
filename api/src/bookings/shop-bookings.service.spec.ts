import { NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { shopPlace } from "./booking-view";
import { ShopBookingsService } from "./shop-bookings.service";

const merchantId = new Types.ObjectId();
const bookingId = new Types.ObjectId();
const now = new Date("2026-11-16T10:00:00Z");

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(found: any = null) {
  const finds: any[] = [];
  const bookingModel = {
    find: jest.fn((filter: any) => {
      finds.push(filter);
      return { sort: () => ({ limit: () => exec([]) }) };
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
  const shop = { timeZone: "Africa/Lagos" };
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
  const service = new ShopBookingsService(
    bookingModel as any,
    userModel as any,
    shops as any,
    {} as any,
    places as any,
  );
  return { service, bookingModel, finds, shops, places };
}

describe("ShopBookingsService.list", () => {
  it.each([
    ["requests", { status: { $in: ["requested", "suggested"] } }],
    ["upcoming", { status: "confirmed", endsAt: { $gt: now } }],
    ["completed", { status: "confirmed", endsAt: { $lte: now } }],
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
      status: "confirmed",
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
