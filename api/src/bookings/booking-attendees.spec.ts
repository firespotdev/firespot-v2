import { staffForBooking, attendeeChoices } from "./booking-attendees";

const tz = "Africa/Lagos";
// 10:00 AM in Lagos.
const now = new Date("2026-11-19T09:00:00Z");
const at = (lagos: string) => new Date(`2026-11-19T${lagos}:00+01:00`);

describe("attendeeChoices", () => {
  const staff = [
    { key: "ada", name: "Ada" },
    { key: "kemi", name: "Kemi" },
    { key: "zainab", name: "Zainab" },
  ];

  it("says when each person is free, then offers the owner", () => {
    const choices = attendeeChoices(
      staff,
      [
        { staffKey: "ada", startsAt: at("14:00"), blockEndsAt: at("15:00") },
        { staffKey: "kemi", startsAt: at("09:30"), blockEndsAt: at("11:00") },
      ],
      now,
      tz,
    );

    expect(choices).toEqual([
      { key: "ada", name: "Ada", line: "Free now until 2:00 PM" },
      { key: "kemi", name: "Kemi", line: "Free from 11:00 AM" },
      { key: "zainab", name: "Zainab", line: "Free now" },
      { key: "me", name: "Me", line: "I’ll attend this one" },
    ]);
  });

  it("ignores bookings that are already over", () => {
    const [ada] = attendeeChoices(
      staff,
      [{ staffKey: "ada", startsAt: at("08:00"), blockEndsAt: at("09:00") }],
      now,
      tz,
    );
    expect(ada.line).toBe("Free now");
  });

  it("uses the earliest booking still to come", () => {
    const [ada] = attendeeChoices(
      staff,
      [
        { staffKey: "ada", startsAt: at("16:00"), blockEndsAt: at("17:00") },
        { staffKey: "ada", startsAt: at("12:00"), blockEndsAt: at("13:00") },
      ],
      now,
      tz,
    );
    expect(ada.line).toBe("Free now until 12:00 PM");
  });
});

describe("staffForBooking", () => {
  const startsAt = new Date("2026-11-19T09:00:00Z"); // 10:00 AM Lagos
  const booking = {
    startsAt,
    endsAt: new Date("2026-11-19T13:00:00Z"),
    blockEndsAt: new Date("2026-11-19T13:30:00Z"),
  };

  it("says who is free for the whole booking and who is busy until when", () => {
    const choices = staffForBooking(
      [
        { key: "ada", name: "Ada" },
        { key: "kemi", name: "Kemi" },
      ],
      [
        {
          staffKey: "kemi",
          startsAt: new Date("2026-11-19T08:00:00Z"),
          blockEndsAt: new Date("2026-11-19T10:00:00Z"),
        },
      ],
      booking,
      "Africa/Lagos",
    );

    expect(choices).toEqual([
      { key: "ada", name: "Ada", line: "Free 10:00 AM — 2:00 PM" },
      { key: "kemi", name: "Kemi", line: "Busy until 11:00 AM" },
      { key: "anyone", name: "Anyone free", line: "First available" },
    ]);
  });
});
