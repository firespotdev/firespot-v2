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
