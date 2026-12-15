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

function service(merchant: unknown) {
  const userModel = { findById: () => ({ select: () => exec(merchant) }) };
  return new BookingShopService(
    userModel as any,
    {} as any,
    {} as any,
    {} as any,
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
