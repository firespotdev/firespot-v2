import {
  BadRequestException,
  ConflictException,
  HttpException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { BookingDayService, NO_SHOW_AFTER_MS } from "./booking-day.service";

const bookingId = new Types.ObjectId();
const startsAt = new Date("2026-11-19T09:00:00Z");
const endsAt = new Date("2026-11-19T13:00:00Z");
const blockEndsAt = new Date("2026-11-19T13:30:00Z");
const now = new Date("2026-11-19T08:58:00Z");

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(booking: Record<string, unknown> = {}, moved = true) {
  const found: any = {
    _id: bookingId,
    status: "confirmed",
    startsAt,
    endsAt,
    blockEndsAt,
    pin: "7314",
    checkInToken: "a".repeat(32),
    wrongPinTries: 0,
    extendedMinutes: 0,
    ...booking,
  };
  const updates: Array<{ filter: any; update: any }> = [];
  const bookingModel = {
    findById: jest.fn(() => ({ select: () => exec(found) })),
    findOneAndUpdate: jest.fn((filter: any, update: any) => {
      updates.push({ filter, update });
      return exec(
        moved ? { ...found, ...update.$set, ...inc(found, update) } : null,
      );
    }),
    updateOne: jest.fn((filter: any, update: any) => {
      updates.push({ filter, update });
      return exec({});
    }),
  };
  const service = new BookingDayService(bookingModel as any);
  return { service, bookingModel, updates, found };
}

/** What $inc would do, so the returned booking looks saved. */
function inc(found: any, update: any) {
  return Object.fromEntries(
    Object.entries(update.$inc ?? {}).map(([key, by]) => [
      key,
      key.includes(".") ? undefined : (found[key] ?? 0) + (by as number),
    ]),
  );
}

describe("BookingDayService.checkIn", () => {
  it("checks the customer in with the QR on their booking", async () => {
    const { service, updates } = setup();

    const booking = await service.checkIn(
      bookingId,
      { token: "a".repeat(32) },
      {},
      now,
    );

    expect(booking.status).toBe("in_progress");
    expect(updates[0].filter).toMatchObject({
      _id: bookingId,
      status: "confirmed",
    });
    expect(updates[0].update.$set).toMatchObject({
      status: "in_progress",
      checkedInAt: now,
      checkInMethod: "qr",
    });
  });

  it("turns away a QR from another booking", async () => {
    const { service } = setup();

    await expect(
      service.checkIn(bookingId, { token: "b".repeat(32) }, {}, now),
    ).rejects.toThrow(BadRequestException);
  });

  it("checks in with the 4-digit PIN", async () => {
    const { service, updates } = setup();

    await service.checkIn(bookingId, { pin: "7314" }, {}, now);

    expect(updates[0].update.$set.checkInMethod).toBe("pin");
  });

  it("counts a wrong PIN and says how many tries are left", async () => {
    const { service, updates } = setup({ wrongPinTries: 0 });

    const error = await service
      .checkIn(bookingId, { pin: "1111" }, {}, now)
      .catch((e: BadRequestException) => e);

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      triesLeft: 4,
    });
    expect(updates[0].update.$set).toMatchObject({ wrongPinTries: 1 });
  });

  it("locks PIN entry after too many wrong tries", async () => {
    const { service } = setup({
      pinLockedUntil: new Date(now.getTime() + 60_000),
    });

    const error = await service
      .checkIn(bookingId, { pin: "7314" }, {}, now)
      .catch((e: HttpException) => e);

    expect((error as HttpException).getStatus()).toBe(429);
  });

  it("checks in without a PIN when the shop says so", async () => {
    const { service, updates } = setup();

    await service.checkIn(bookingId, "no_pin", {}, now);

    expect(updates[0].update.$set.checkInMethod).toBe("no_pin");
  });

  it("asks for the QR or the PIN, not both or neither", async () => {
    const { service } = setup();

    await expect(service.checkIn(bookingId, {}, {}, now)).rejects.toThrow(
      BadRequestException,
    );
  });

  it("only checks in a confirmed booking", async () => {
    const { service } = setup({ status: "requested" });

    await expect(
      service.checkIn(bookingId, { pin: "7314" }, {}, now),
    ).rejects.toThrow(ConflictException);
  });

  it("puts the person who attends on a booking nobody was assigned to", async () => {
    const { service, updates } = setup();

    await service.checkIn(
      bookingId,
      { pin: "7314" },
      { attendee: { key: "ada", name: "Ada" } },
      now,
    );

    expect(updates[0].update.$set).toMatchObject({
      staffKey: "ada",
      staffName: "Ada",
    });
  });

  it("keeps the person the customer picked", async () => {
    const { service, updates } = setup({ staffKey: "kemi", staffName: "Kemi" });

    await service.checkIn(
      bookingId,
      { pin: "7314" },
      { attendee: { key: "ada", name: "Ada" } },
      now,
    );

    expect(updates[0].update.$set.staffKey).toBeUndefined();
  });
});

describe("BookingDayService.extend", () => {
  it("adds 30 minutes to a visit that is running over", async () => {
    const { service, updates } = setup({ status: "in_progress" });

    await service.extend(bookingId);

    expect(updates[0].filter).toMatchObject({ status: "in_progress" });
    expect(updates[0].update.$set).toMatchObject({
      endsAt: new Date(endsAt.getTime() + 30 * 60_000),
      blockEndsAt: new Date(blockEndsAt.getTime() + 30 * 60_000),
    });
    expect(updates[0].update.$inc).toEqual({ extendedMinutes: 30 });
  });

  it("only extends a booking that has started", async () => {
    const { service } = setup({ status: "confirmed" });

    await expect(service.extend(bookingId)).rejects.toThrow(ConflictException);
  });
});

describe("BookingDayService.markNoShow", () => {
  const late = new Date(startsAt.getTime() + NO_SHOW_AFTER_MS);

  it("marks a customer who didn't come, 30 minutes after the start", async () => {
    const { service, updates } = setup();

    const booking = await service.markNoShow(bookingId, late);

    expect(booking.status).toBe("no_show");
    expect(updates[0].filter).toMatchObject({ status: "confirmed" });
    expect(updates[0].update.$set).toMatchObject({
      status: "no_show",
      noShowAt: late,
    });
  });

  it("waits until 30 minutes after the start", async () => {
    const { service } = setup();

    await expect(
      service.markNoShow(bookingId, new Date(late.getTime() - 60_000)),
    ).rejects.toThrow(ConflictException);
  });

  it("can't mark a customer who checked in", async () => {
    const { service } = setup({ status: "in_progress" });

    await expect(service.markNoShow(bookingId, late)).rejects.toThrow(
      ConflictException,
    );
  });
});
