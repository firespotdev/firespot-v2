import {
  freeCancelHours,
  insideWindow,
  bookingDeposit,
  quoteDeposit,
  bookingLength,
  nextOpenSlot,
  openSlots,
  staffKey,
  type DayHours,
  type SlotQuery,
} from "./booking-rules";

const weekdays: DayHours[] = ["MON", "TUE", "WED", "THU", "FRI"].map((day) => ({
  day,
  enabled: true,
  opensAt: "09:00",
  closesAt: "18:00",
  closesNextDay: false,
}));

// Thursday 19 November 2026, 07:00 in Lagos.
const thursdayMorning = new Date("2026-11-19T06:00:00Z");
const lagos = (time: string, date = "2026-11-19") =>
  new Date(`${date}T${time}:00+01:00`);

const query = (overrides: Partial<SlotQuery> = {}): SlotQuery => ({
  date: "2026-11-19",
  days: weekdays,
  timeZone: "Africa/Lagos",
  lengthMinutes: 60,
  blockMinutes: 60,
  capacity: 1,
  busy: [],
  now: thursdayMorning,
  ...overrides,
});

const times = (slots: Date[]) =>
  slots.map((slot) =>
    slot.toLocaleTimeString("en-GB", {
      timeZone: "Africa/Lagos",
      hour: "2-digit",
      minute: "2-digit",
    }),
  );

describe("bookingLength", () => {
  it("adds the gaps between services but leaves the last one out of the visit", () => {
    expect(
      bookingLength([
        { durationMinutes: 240, gapMinutes: 30 },
        { durationMinutes: 60, gapMinutes: 15 },
      ]),
    ).toEqual({ lengthMinutes: 330, blockMinutes: 345 });
  });

  it("treats a missing gap as none", () => {
    expect(bookingLength([{ durationMinutes: 45 }])).toEqual({
      lengthMinutes: 45,
      blockMinutes: 45,
    });
  });
});

describe("openSlots", () => {
  it("offers every half hour that fits before closing", () => {
    const slots = times(openSlots(query({ lengthMinutes: 240 })));
    expect(slots[0]).toBe("09:00");
    expect(slots.at(-1)).toBe("14:00");
    expect(slots).toHaveLength(11);
  });

  it("lets the trailing gap run past closing", () => {
    const slots = times(
      openSlots(query({ lengthMinutes: 60, blockMinutes: 90 })),
    );
    expect(slots.at(-1)).toBe("17:00");
  });

  it("offers nothing on a closed day", () => {
    expect(openSlots(query({ date: "2026-11-21" }))).toEqual([]);
  });

  it("skips times that have already passed", () => {
    const slots = times(openSlots(query({ now: lagos("10:10") })));
    expect(slots[0]).toBe("10:30");
  });

  it("skips blocked time even when the shop has room for more", () => {
    const slots = times(
      openSlots(
        query({
          capacity: 3,
          busy: [
            { start: lagos("10:00"), end: lagos("11:00"), blocksAll: true },
          ],
        }),
      ),
    );
    expect(slots).not.toContain("10:00");
    expect(slots).not.toContain("10:30");
    expect(slots).toContain("11:00");
  });

  it("skips times a booking already holds", () => {
    const slots = times(
      openSlots(
        query({ busy: [{ start: lagos("10:00"), end: lagos("11:30") }] }),
      ),
    );
    expect(slots).not.toContain("09:30");
    expect(slots).not.toContain("10:00");
    expect(slots).not.toContain("11:00");
    expect(slots).toContain("09:00");
    expect(slots).toContain("11:30");
  });

  it("keeps a time open while the shop has room for another customer", () => {
    const slots = times(
      openSlots(
        query({
          capacity: 2,
          busy: [{ start: lagos("10:00"), end: lagos("11:00") }],
        }),
      ),
    );
    expect(slots).toContain("10:00");
  });

  it("blocks a picked person who is already booked", () => {
    const busy = [
      { start: lagos("10:00"), end: lagos("11:00"), staffKey: "ada" },
    ];
    expect(
      times(openSlots(query({ capacity: 3, busy, staffKey: "ada" }))),
    ).not.toContain("10:00");
    expect(
      times(openSlots(query({ capacity: 3, busy, staffKey: "kemi" }))),
    ).toContain("10:00");
  });

  it("runs past midnight when the shop closes the next day", () => {
    const late: DayHours[] = [
      {
        day: "THU",
        enabled: true,
        opensAt: "20:00",
        closesAt: "02:00",
        closesNextDay: true,
      },
    ];
    const slots = times(openSlots(query({ days: late })));
    expect(slots[0]).toBe("20:00");
    expect(slots.at(-1)).toBe("01:00");
  });
});

describe("nextOpenSlot", () => {
  it("finds the first open time on a later day", () => {
    const friday = query({
      now: lagos("17:30"),
    });
    expect(nextOpenSlot(friday, 14)?.toISOString()).toBe(
      lagos("09:00", "2026-11-20").toISOString(),
    );
  });

  it("gives up when nothing is open in the window", () => {
    expect(nextOpenSlot(query({ days: [] }), 7)).toBeNull();
  });
});

describe("bookingDeposit", () => {
  const services = [
    { price: 30_000, depositAmount: null },
    { price: 10_000, depositAmount: null },
  ];

  it("takes the shop's share of the total", () => {
    expect(
      bookingDeposit(services, { amount: 25, depositType: "PERCENTAGE" }),
    ).toBe(10_000);
  });

  it("takes a fixed deposit once per booking", () => {
    expect(
      bookingDeposit(services, { amount: 5_000, depositType: "FIXED" }),
    ).toBe(5_000);
  });

  it("uses a service's own deposit in place of the shop's", () => {
    expect(
      bookingDeposit(
        [
          { price: 30_000, depositAmount: 7_500 },
          { price: 10_000, depositAmount: null },
        ],
        { amount: 25, depositType: "PERCENTAGE" },
      ),
    ).toBe(10_000);
  });

  it("skips the fixed deposit when every service sets its own", () => {
    expect(
      bookingDeposit([{ price: 30_000, depositAmount: 7_500 }], {
        amount: 5_000,
        depositType: "FIXED",
      }),
    ).toBe(7_500);
  });

  it("never asks for more than the total", () => {
    expect(
      bookingDeposit([{ price: 3_000, depositAmount: null }], {
        amount: 5_000,
        depositType: "FIXED",
      }),
    ).toBe(3_000);
  });

  it("rounds to whole naira", () => {
    expect(
      bookingDeposit([{ price: 999, depositAmount: null }], {
        amount: 25,
        depositType: "PERCENTAGE",
      }),
    ).toBe(250);
  });

  it("is nothing when the shop takes no deposit", () => {
    expect(bookingDeposit(services, undefined)).toBe(0);
  });
});

describe("staffKey", () => {
  it("hides the phone number behind a stable key", () => {
    const key = staffKey("+2348031230000");
    expect(key).toBe(staffKey("+2348031230000"));
    expect(key).not.toContain("803");
    expect(key).toHaveLength(12);
  });
});

describe("cancellation window", () => {
  const startsAt = new Date("2026-11-19T09:00:00Z");
  const hoursBefore = (h: number) =>
    new Date(startsAt.getTime() - h * 3_600_000);

  it("is the shop's hours, 24 by default, or never free", () => {
    expect(
      freeCancelHours({ freeCancellations: true, freeCancellationHours: 12 }),
    ).toBe(12);
    expect(freeCancelHours({ freeCancellations: true })).toBe(24);
    expect(
      freeCancelHours({ freeCancellations: false, freeCancellationHours: 12 }),
    ).toBeNull();
    expect(freeCancelHours(null)).toBeNull();
  });

  it("is late inside the window, and always when nothing is free", () => {
    expect(insideWindow(startsAt, hoursBefore(25), 24)).toBe(false);
    expect(insideWindow(startsAt, hoursBefore(23), 24)).toBe(true);
    expect(insideWindow(startsAt, hoursBefore(100), null)).toBe(true);
  });
});

describe("quoteDeposit", () => {
  it("takes the shop's percentage of the quoted total", () => {
    expect(
      quoteDeposit(95_000, { depositType: "PERCENTAGE", amount: 25 }),
    ).toBe(23_750);
  });

  it("takes a fixed deposit, never more than the total", () => {
    expect(quoteDeposit(95_000, { depositType: "FIXED", amount: 10_000 })).toBe(
      10_000,
    );
    expect(quoteDeposit(5_000, { depositType: "FIXED", amount: 10_000 })).toBe(
      5_000,
    );
  });

  it("is nothing when the shop has no deposit rule", () => {
    expect(quoteDeposit(95_000, undefined)).toBe(0);
  });
});
