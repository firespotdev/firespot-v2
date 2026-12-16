import { BadRequestException } from "@nestjs/common";
import { Types } from "mongoose";
import { BookingCalendarService } from "./booking-calendar.service";

const merchantId = new Types.ObjectId();
const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

const booking = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  sequence: 3,
  status: "confirmed",
  startsAt: new Date("2026-11-19T08:30:00Z"),
  endsAt: new Date("2026-11-19T09:15:00Z"),
  customerName: "Ngozi Umeh",
  services: [{ name: "Gel manicure", imageUrl: "nails.png" }],
  staffKey: "kemi",
  staffName: "Kemi",
  ...overrides,
});

function setup(
  rows: unknown[] = [],
  blocks: unknown[] = [],
  staff = [{ key: "kemi", name: "Kemi" }],
) {
  const finds: any[] = [];
  const bookingModel = {
    find: jest.fn((filter: any) => {
      finds.push(filter);
      return {
        sort: () => ({ select: () => ({ lean: () => exec(rows) }) }),
        select: () => ({ lean: () => exec(rows) }),
      };
    }),
  };
  const blockModel = {
    find: jest.fn(() => ({
      sort: () => ({ lean: () => exec(blocks) }),
    })),
    create: jest.fn((doc: any) => Promise.resolve({ _id: "b1", ...doc })),
  };
  const shops = {
    load: jest.fn(() => Promise.resolve({ timeZone: "Africa/Lagos", staff })),
  };
  const service = new BookingCalendarService(
    bookingModel as any,
    blockModel as any,
    shops as any,
  );
  return { service, finds, blockModel };
}

describe("BookingCalendarService.day", () => {
  it("lists the day's bookings in the shop's time zone", async () => {
    const { service, finds } = setup([booking()]);
    const day = await service.day(String(merchantId), "2026-11-19");
    expect(finds[0].startsAt).toEqual({
      $gte: new Date("2026-11-18T23:00:00Z"),
      $lt: new Date("2026-11-19T23:00:00Z"),
    });
    expect(finds[0].status.$in).not.toContain("requested");
    expect(day.staff).toEqual([{ key: "kemi", name: "Kemi" }]);
    expect(day.bookings[0]).toMatchObject({
      title: "Gel manicure",
      imageUrl: "nails.png",
      minutes: 45,
      customer: "Ngozi U.",
      staffName: "Kemi",
      needsSomeone: false,
    });
  });

  it("says when a confirmed booking still needs someone", async () => {
    const { service } = setup([
      booking({ staffKey: undefined, staffName: undefined }),
    ]);
    const day = await service.day(String(merchantId), "2026-11-19");
    expect(day.bookings[0].needsSomeone).toBe(true);
  });

  it("never asks for someone when the shop has no staff", async () => {
    const { service } = setup(
      [booking({ staffKey: undefined, staffName: undefined })],
      [],
      [],
    );
    const day = await service.day(String(merchantId), "2026-11-19");
    expect(day.bookings[0].needsSomeone).toBe(false);
  });

  it("turns down a date that isn't one", async () => {
    const { service } = setup();
    await expect(
      service.day(String(merchantId), "19-11"),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("BookingCalendarService.month", () => {
  it("counts each day's bookings and flags the ones needing someone", async () => {
    const { service, finds } = setup([
      booking(),
      booking({ staffKey: undefined }),
      booking({ startsAt: new Date("2026-11-20T09:00:00Z") }),
    ]);
    const month = await service.month(String(merchantId), "2026-11");
    expect(finds[0].status.$in).not.toContain("cancelled");
    expect(month.days).toEqual({
      "2026-11-19": { count: 2, needsSomeone: true },
      "2026-11-20": { count: 1, needsSomeone: false },
    });
  });
});

describe("BookingCalendarService.block", () => {
  const now = new Date("2026-11-19T08:00:00Z");

  it("blocks a time on a day", async () => {
    const { service, blockModel } = setup();
    await service.block(
      String(merchantId),
      { date: "2026-11-20", from: "12:00", to: "14:00" },
      now,
    );
    expect(blockModel.create).toHaveBeenCalledWith({
      merchantId,
      startsAt: new Date("2026-11-20T11:00:00Z"),
      endsAt: new Date("2026-11-20T13:00:00Z"),
      wholeDay: false,
    });
  });

  it("blocks the whole day", async () => {
    const { service, blockModel } = setup();
    await service.block(
      String(merchantId),
      { date: "2026-11-20", wholeDay: true },
      now,
    );
    expect(blockModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        startsAt: new Date("2026-11-19T23:00:00Z"),
        endsAt: new Date("2026-11-20T23:00:00Z"),
        wholeDay: true,
      }),
    );
  });

  it("needs From before To", async () => {
    const { service } = setup();
    await expect(
      service.block(
        String(merchantId),
        { date: "2026-11-20", from: "14:00", to: "12:00" },
        now,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("won't block a time that has passed", async () => {
    const { service } = setup();
    await expect(
      service.block(
        String(merchantId),
        { date: "2026-11-18", wholeDay: true },
        now,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
