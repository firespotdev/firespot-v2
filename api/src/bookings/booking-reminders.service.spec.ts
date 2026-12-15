import { Types } from "mongoose";
import { BookingRemindersService } from "./booking-reminders.service";

const merchantId = new Types.ObjectId();
// 8:00 AM in Lagos on Wed 18 Nov.
const now = new Date("2026-11-18T07:00:00Z");
const minutes = (n: number) => new Date(now.getTime() + n * 60_000);
const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function booking(extra: Record<string, unknown> = {}): any {
  return {
    _id: new Types.ObjectId(),
    merchantId,
    customerUserId: new Types.ObjectId(),
    customerPhone: "+2348000000101",
    status: "confirmed",
    services: [{ name: "Braids" }, { name: "Pedicure" }],
    pin: "7314",
    ...extra,
  };
}

function setup(found: any[], opts: { claimed?: boolean } = {}) {
  const finds: any[] = [];
  const claims: any[] = [];
  const bookingModel = {
    find: jest.fn((filter: any) => {
      finds.push(filter);
      return { select: () => ({ limit: () => exec(found) }) };
    }),
    findOneAndUpdate: jest.fn((filter: any, update: any) => {
      claims.push({ filter, update });
      return exec(opts.claimed === false ? null : {});
    }),
  };
  const userModel = {
    findById: () => ({
      select: () => ({
        lean: () =>
          exec({
            businessName: "Theatre of Dreams",
            activeHoursSetup: { openingHours: { timezone: "Africa/Lagos" } },
          }),
      }),
    }),
  };
  const notifier = { remindCustomer: jest.fn(() => Promise.resolve()) };
  const service = new BookingRemindersService(
    bookingModel as any,
    userModel as any,
    notifier as any,
  );
  return { service, finds, claims, notifier };
}

describe("BookingRemindersService", () => {
  beforeEach(() => {
    process.env.FRONTEND_URL = "https://lite.firespot.co";
  });

  it("reminds the customer the day before, with their PIN", async () => {
    // 10:00 AM Lagos tomorrow.
    const tomorrow = booking({ startsAt: new Date("2026-11-19T09:00:00Z") });
    const { service, finds, claims, notifier } = setup([tomorrow]);

    await service.remindDayBefore(now);

    expect(finds[0]).toMatchObject({
      status: "confirmed",
      remindedDayAt: null,
      startsAt: { $gt: minutes(120), $lte: minutes(24 * 60) },
    });
    expect(claims[0]).toEqual({
      filter: { _id: tomorrow._id, remindedDayAt: null },
      update: { $set: { remindedDayAt: now } },
    });
    expect(notifier.remindCustomer).toHaveBeenCalledWith(
      tomorrow,
      ["Braids and pedicure tomorrow at 10 AM", "Your PIN is 7314"],
      expect.objectContaining({ type: "booking.reminder" }),
    );
  });

  it("reminds again 2 hours before, saying today", async () => {
    const soon = booking({ startsAt: new Date("2026-11-18T08:30:00Z") });
    const { service, finds, notifier } = setup([soon]);

    await service.remindSoon(now);

    expect(finds[0]).toMatchObject({
      status: "confirmed",
      remindedSoonAt: null,
      startsAt: { $gt: now, $lte: minutes(120) },
    });
    expect(notifier.remindCustomer).toHaveBeenCalledWith(
      soon,
      ["Braids and pedicure today at 9:30 AM", "Your PIN is 7314"],
      expect.anything(),
    );
  });

  it("tells a customer who is 10 minutes late that the shop is waiting", async () => {
    const late = booking({ startsAt: minutes(-12) });
    const { service, finds, notifier } = setup([late]);

    await service.tellLate(now);

    expect(finds[0]).toMatchObject({
      status: "confirmed",
      lateNoticeAt: null,
      startsAt: { $lte: minutes(-10), $gt: minutes(-30) },
    });
    expect(notifier.remindCustomer).toHaveBeenCalledWith(
      late,
      [
        "Theatre of Dreams is waiting for you",
        "Your booking was at 7:48 AM. Your PIN is 7314",
      ],
      expect.anything(),
    );
  });

  it("leaves the PIN out for a booking made before PINs", async () => {
    const old = booking({ pin: undefined, startsAt: minutes(-12) });
    const soon = booking({ pin: undefined, startsAt: minutes(90) });
    const { service, notifier } = setup([old]);
    const later = setup([soon]);

    await service.tellLate(now);
    await later.service.remindSoon(now);

    expect(notifier.remindCustomer).toHaveBeenCalledWith(
      old,
      ["Theatre of Dreams is waiting for you", "Your booking was at 7:48 AM."],
      expect.anything(),
    );
    expect(later.notifier.remindCustomer).toHaveBeenCalledWith(
      soon,
      ["Braids and pedicure today at 9:30 AM", ""],
      expect.anything(),
    );
  });

  it("asks for feedback the day after the visit, linking the feedback page", async () => {
    const done = booking({ status: "done", doneAt: minutes(-25 * 60) });
    const { service, finds, notifier } = setup([done]);

    await service.askFeedback(now);

    expect(finds[0]).toMatchObject({
      status: "done",
      feedbackAskedAt: null,
      doneAt: { $lte: minutes(-24 * 60), $gt: minutes(-7 * 24 * 60) },
    });
    expect(notifier.remindCustomer).toHaveBeenCalledWith(
      done,
      ["How was your visit to Theatre of Dreams?", "Rate your experience"],
      {
        type: "booking.feedback",
        link: `https://lite.firespot.co/activity/bookings/${String(done._id)}/feedback`,
      },
    );
  });

  it("sends nothing when another run already claimed the message", async () => {
    const { service, notifier } = setup([booking({ startsAt: minutes(60) })], {
      claimed: false,
    });

    await service.remindSoon(now);

    expect(notifier.remindCustomer).not.toHaveBeenCalled();
  });
});
