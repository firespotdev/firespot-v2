import { Types } from "mongoose";
import { BookingOverrunService } from "./booking-overrun.service";

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const at = (time: string) => new Date(`2026-12-21T${time}:00Z`);

const extended = {
  _id: new Types.ObjectId(),
  merchantId: new Types.ObjectId(),
  staffKey: "kemi",
  extendedMinutes: 30,
  blockEndsAt: at("13:30"),
};
const nextUp = {
  _id: new Types.ObjectId(),
  staffKey: "kemi",
  startsAt: at("13:00"),
};

function setup(
  next: Record<string, unknown>[],
  opts: { capacity?: number; busy?: number } = {},
) {
  const filters: Record<string, unknown>[] = [];
  const bookingModel = {
    find: jest.fn((filter: Record<string, unknown>) => {
      filters.push(filter);
      return { sort: () => ({ limit: () => exec(next) }) };
    }),
    countDocuments: jest.fn(() => exec(opts.busy ?? 1)),
  };
  const shops = {
    load: jest.fn(() =>
      Promise.resolve({
        capacity: opts.capacity ?? 1,
        timeZone: "Africa/Lagos",
        merchant: { businessName: "Firespor" },
      }),
    ),
  };
  const notifier = { remindCustomer: jest.fn(() => Promise.resolve()) };
  const service = new BookingOverrunService(
    bookingModel as never,
    shops as never,
    notifier as never,
  );
  return { service, notifier, filters };
}

describe("BookingOverrunService.tellNext", () => {
  it("tells the next customer how late their booking may start", async () => {
    const { service, notifier, filters } = setup([nextUp]);
    await service.tellNext(extended as never);
    expect(filters[0]).toEqual({
      _id: { $ne: extended._id },
      merchantId: extended.merchantId,
      status: "confirmed",
      startsAt: { $gte: at("13:00"), $lt: at("13:30") },
    });
    expect(notifier.remindCustomer).toHaveBeenCalledWith(
      nextUp,
      [
        "Firespor is running late",
        "Your 2 PM booking may start about 30 minutes late.",
      ],
      { type: "booking.running_over" },
    );
  });

  it("says nothing when nobody is booked into the extra time", async () => {
    const { service, notifier } = setup([]);
    await service.tellNext(extended as never);
    expect(notifier.remindCustomer).not.toHaveBeenCalled();
  });

  it("skips a customer someone else can still see on time", async () => {
    const { service, notifier } = setup([{ ...nextUp, staffKey: "ada" }], {
      capacity: 2,
      busy: 1,
    });
    await service.tellNext(extended as never);
    expect(notifier.remindCustomer).not.toHaveBeenCalled();
  });

  it("tells them when every place is still taken", async () => {
    const { service, notifier } = setup([{ ...nextUp, staffKey: undefined }], {
      capacity: 2,
      busy: 2,
    });
    await service.tellNext(extended as never);
    expect(notifier.remindCustomer).toHaveBeenCalledTimes(1);
  });

  it("never fails the extension itself", async () => {
    const { service, notifier } = setup([nextUp]);
    notifier.remindCustomer.mockRejectedValue(new Error("down"));
    await expect(service.tellNext(extended as never)).resolves.toBeUndefined();
  });
});
