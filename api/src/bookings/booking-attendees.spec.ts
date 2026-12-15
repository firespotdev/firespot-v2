import { attendeeChoices } from "./booking-attendees";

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
