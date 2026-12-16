import { MAX_MINUTES, MIN_MINUTES } from "../../../shared/ipc/timer";

/** The preset lengths, in the order the Timer sheet shows them. */
export const PRESET_MINUTES = [25, 5, 15] as const;

/** A length typed into the minutes field, as a whole number inside the allowed range. */
export function chosenMinutes(text: string): number {
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(Number(text)) || MIN_MINUTES));
}

/** Fraction of the timer that has elapsed, 0..1 (0 when there is no length). */
export function elapsedFraction(totalMs: number, leftMs: number): number {
  return totalMs > 0 ? Math.min(1, Math.max(0, 1 - leftMs / totalMs)) : 0;
}
