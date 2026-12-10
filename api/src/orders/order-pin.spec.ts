import { checkPin, MAX_PIN_TRIES, PIN_LOCK_MS } from "./order-pin";

const now = new Date("2026-12-09T10:00:00Z");

describe("checkPin", () => {
  it("matches the right PIN", () => {
    expect(checkPin({ wrongPinTries: 2 }, "1234", "1234", now)).toEqual({
      result: "match",
    });
  });

  it("counts a wrong PIN and says how many tries are left", () => {
    expect(checkPin({ wrongPinTries: 1 }, "1234", "0000", now)).toEqual({
      result: "wrong",
      triesLeft: 3,
      next: { wrongPinTries: 2, pinLockedUntil: null },
    });
  });

  it("locks for 15 minutes on the fifth wrong try", () => {
    const check = checkPin(
      { wrongPinTries: MAX_PIN_TRIES - 1 },
      "1234",
      "0000",
      now,
    );
    expect(check).toEqual({
      result: "wrong",
      triesLeft: 0,
      next: {
        wrongPinTries: 0,
        pinLockedUntil: new Date(now.getTime() + PIN_LOCK_MS),
      },
    });
  });

  it("refuses even the right PIN while locked", () => {
    const lockedUntil = new Date(now.getTime() + 60_000);
    expect(
      checkPin(
        { wrongPinTries: 0, pinLockedUntil: lockedUntil },
        "1234",
        "1234",
        now,
      ),
    ).toEqual({ result: "locked", lockedUntil });
  });

  it("starts the count again once the lock has passed", () => {
    const check = checkPin(
      { wrongPinTries: 4, pinLockedUntil: new Date(now.getTime() - 1) },
      "1234",
      "0000",
      now,
    );
    expect(check).toMatchObject({ result: "wrong", triesLeft: 4 });
  });
});
