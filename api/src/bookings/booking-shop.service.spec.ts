import { Types } from "mongoose";
import { BookingShopService } from "./booking-shop.service";
import { staffKey } from "./booking-rules";

const merchantId = new Types.ObjectId();

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function shopWith(overrides: Record<string, unknown> = {}) {
  return {
    _id: merchantId,
    planTier: "PROMAX",
    planStatus: "active",
    kycCompletedAt: new Date(),
    paystackSubaccountCode: "ACCT_x",
    paystackCollectionEnabled: true,
    activeHoursSetup: {
      openingHours: { timezone: "Africa/Lagos" },
      appointmentAndReservation: {
        bookingType: "APPOINTMENT",
        attendanceMode: "CUSTOMER_PICKS",
        bookableHours: { days: [] },
        capacity: { customersAtOnce: 3 },
        deposit: { amount: 25, depositType: "PERCENTAGE" },
      },
    },
    employeeSetup: {
      staff: [
        {
          name: "Ada",
          phoneNumber: "+2348031230000",
          role: "Stylist",
          takesBookings: true,
        },
        { name: "Tunde", phoneNumber: "+2348031230001", takesBookings: false },
      ],
    },
    ...overrides,
  };
}

function service(
  merchant: unknown,
  models: { bookingModel?: unknown; blockModel?: unknown } = {},
) {
  const userModel = { findById: () => ({ select: () => exec(merchant) }) };
  return new BookingShopService(
    userModel as any,
    {} as any,
    {} as any,
    (models.bookingModel ?? {}) as any,
    (models.blockModel ?? {}) as any,
  );
}

describe("BookingShopService.load", () => {
  it("lists the people who take bookings when customers pick on Pro Max", async () => {
    const shop = await service(shopWith()).load(String(merchantId));
    expect(shop.staff).toEqual([
      { key: staffKey("+2348031230000"), name: "Ada", role: "Stylist" },
    ]);
    expect(shop.capacity).toBe(3);
  });

  it("lets no one be picked when the shop assigns people itself", async () => {
    const merchant = shopWith();
    (
      merchant.activeHoursSetup.appointmentAndReservation as any
    ).attendanceMode = "SHOP_ASSIGNS";
    const shop = await service(merchant).load(String(merchantId));
    expect(shop.staff).toEqual([]);
  });

  it("lets no one be picked on Pro", async () => {
    const shop = await service(shopWith({ planTier: "PRO" })).load(
      String(merchantId),
    );
    expect(shop.staff).toEqual([]);
  });

  it("turns away bookings on Lite", async () => {
    await expect(
      service(shopWith({ planTier: "LITE" })).load(String(merchantId)),
    ).rejects.toThrow("This shop isn't taking bookings right now");
  });

  it("turns away bookings until who attends is set", async () => {
    const merchant = shopWith();
    delete (merchant.activeHoursSetup.appointmentAndReservation as any)
      .attendanceMode;
    await expect(service(merchant).load(String(merchantId))).rejects.toThrow(
      "This shop isn't taking bookings right now",
    );
  });
});

describe("BookingShopService.bookingSlots", () => {
  it("leaves the booking's own time out of the busy times", async () => {
    const shops = service(shopWith());
    const shop = await shops.load(String(merchantId));
    jest.spyOn(shops, "load").mockResolvedValue(shop);
    const slots = jest.spyOn(shops, "slots").mockResolvedValue([]);
    const bookingId = new Types.ObjectId();
    const result = await shops.bookingSlots(
      {
        _id: bookingId,
        merchantId,
        services: [
          {
            productId: new Types.ObjectId(),
            name: "Braids",
            price: 1,
            durationMinutes: 60,
            gapMinutes: 0,
          },
        ],
      } as any,
      "2026-11-20",
    );
    expect(slots).toHaveBeenCalledWith(
      shop,
      [expect.objectContaining({ durationMinutes: 60 })],
      "2026-11-20",
      null,
      bookingId,
    );
    expect(result).toEqual({
      date: "2026-11-20",
      timeZone: "Africa/Lagos",
      slots: [],
    });
  });
});

describe("BookingShopService.slots", () => {
  it("keeps blocked time closed to everyone", async () => {
    const found = (rows: unknown[]) => ({
      find: jest.fn(() => ({
        select: () => ({ lean: () => exec(rows) }),
      })),
    });
    const blockModel = found([
      {
        startsAt: new Date("2026-11-20T08:00:00Z"),
        endsAt: new Date("2026-11-20T17:00:00Z"),
      },
    ]);
    const shops = service(
      shopWith({
        activeHoursSetup: {
          openingHours: { timezone: "Africa/Lagos" },
          appointmentAndReservation: {
            bookingType: "APPOINTMENT",
            attendanceMode: "SHOP_ASSIGNS",
            bookableHours: {
              days: ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map(
                (day) => ({
                  day,
                  enabled: true,
                  opensAt: "09:00",
                  closesAt: "17:00",
                }),
              ),
            },
            capacity: { customersAtOnce: 3 },
          },
        },
      }),
      { bookingModel: found([]), blockModel },
    );
    const shop = await shops.load(String(merchantId));
    jest.useFakeTimers({ now: new Date("2026-11-19T10:00:00Z") });
    const slots = await shops.slots(
      shop,
      [{ durationMinutes: 60 } as any],
      "2026-11-20",
      null,
    );
    jest.useRealTimers();
    expect(blockModel.find).toHaveBeenCalledWith(
      expect.objectContaining({ merchantId }),
    );
    expect(slots).toEqual([]);
  });
});
