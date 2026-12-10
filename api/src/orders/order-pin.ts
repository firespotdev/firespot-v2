/** Wrong PIN tries before entry locks, and how long it stays locked. */
export const MAX_PIN_TRIES = 5;
export const PIN_LOCK_MS = 15 * 60_000;

export interface PinState {
  wrongPinTries: number;
  pinLockedUntil?: Date | null;
}

export type PinCheck =
  | { result: "locked"; lockedUntil: Date }
  | { result: "match" }
  | {
      result: "wrong";
      triesLeft: number;
      /** What to save on the order. */
      next: { wrongPinTries: number; pinLockedUntil: Date | null };
    };

/**
 * Checks a handover PIN against the order's. Five wrong tries lock entry for
 * 15 minutes, after which the count starts again.
 */
export function checkPin(
  state: PinState,
  pin: string,
  entered: string,
  now: Date,
): PinCheck {
  const lockedUntil = state.pinLockedUntil
    ? new Date(state.pinLockedUntil)
    : null;
  if (lockedUntil && lockedUntil > now) {
    return { result: "locked", lockedUntil };
  }
  const tries = lockedUntil ? 0 : state.wrongPinTries;
  if (entered === pin) return { result: "match" };
  const wrong = tries + 1;
  if (wrong >= MAX_PIN_TRIES) {
    return {
      result: "wrong",
      triesLeft: 0,
      next: {
        wrongPinTries: 0,
        pinLockedUntil: new Date(now.getTime() + PIN_LOCK_MS),
      },
    };
  }
  return {
    result: "wrong",
    triesLeft: MAX_PIN_TRIES - wrong,
    next: { wrongPinTries: wrong, pinLockedUntil: null },
  };
}
