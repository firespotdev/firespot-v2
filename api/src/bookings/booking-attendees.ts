export interface StaffPerson {
  key: string;
  name: string;
}

export interface StaffBusy {
  staffKey?: string | null;
  startsAt: Date;
  blockEndsAt: Date;
}

export interface AttendeeChoice {
  key: string;
  name: string;
  line: string;
}

/** The key for "Me": the owner attends. */
export const OWNER_KEY = "me";

const timeIn = (at: Date, timeZone: string) =>
  at.toLocaleTimeString("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  });

/** "Free now", "Free now until 2:00 PM" or "Free from 11:00 AM". */
function freeLine(busy: StaffBusy[], now: Date, timeZone: string): string {
  const ahead = busy
    .filter((block) => block.blockEndsAt > now)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const current = ahead.find((block) => block.startsAt <= now);
  if (current) return `Free from ${timeIn(current.blockEndsAt, timeZone)}`;
  const next = ahead[0];
  return next
    ? `Free now until ${timeIn(next.startsAt, timeZone)}`
    : "Free now";
}

/**
 * Who can attend a customer nobody was assigned to: each person who takes
 * bookings with when they're free today, then the owner.
 */
export function attendeeChoices(
  staff: StaffPerson[],
  busy: StaffBusy[],
  now: Date,
  timeZone: string,
): AttendeeChoice[] {
  return [
    ...staff.map((person) => ({
      key: person.key,
      name: person.name,
      line: freeLine(
        busy.filter((block) => block.staffKey === person.key),
        now,
        timeZone,
      ),
    })),
    { key: OWNER_KEY, name: "Me", line: "I’ll attend this one" },
  ];
}

/** The key for "Anyone free": nobody named, whoever is free on the day. */
export const ANYONE_KEY = "anyone";

/**
 * "Who's doing this?": each person with whether they're free for the
 * booking's whole time ("Free 10:00 AM — 2:00 PM") or when they're busy
 * until ("Busy until 11:00 AM"), then anyone free.
 */
export function staffForBooking(
  staff: StaffPerson[],
  busy: StaffBusy[],
  booking: { startsAt: Date; endsAt: Date; blockEndsAt?: Date },
  timeZone: string,
): AttendeeChoice[] {
  const until = booking.blockEndsAt ?? booking.endsAt;
  return [
    ...staff.map((person) => {
      const clash = busy
        .filter(
          (block) =>
            block.staffKey === person.key &&
            block.startsAt < until &&
            block.blockEndsAt > booking.startsAt,
        )
        .sort((a, b) => b.blockEndsAt.getTime() - a.blockEndsAt.getTime())[0];
      return {
        key: person.key,
        name: person.name,
        line: clash
          ? `Busy until ${timeIn(clash.blockEndsAt, timeZone)}`
          : `Free ${timeIn(booking.startsAt, timeZone)} — ${timeIn(booking.endsAt, timeZone)}`,
      };
    }),
    { key: ANYONE_KEY, name: "Anyone free", line: "First available" },
  ];
}
