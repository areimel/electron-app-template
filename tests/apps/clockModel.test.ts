import { describe, expect, it } from "vitest";
import { formatDay, formatTime, formatWeekday, msToNextMinute } from "../../renderer/widget/clock/clockModel";

const at = new Date(2026, 11, 16, 14, 5, 30);   // Wednesday, local time

describe("clock formatting", () => {
  it("uses 24 hours where the locale does", () => {
    expect(formatTime(at, "de-DE")).toEqual({ time: "14:05", period: "" });
  });
  it("uses 12 hours with a period where the locale does", () => {
    expect(formatTime(at, "en-US")).toEqual({ time: "2:05", period: "PM" });
    expect(formatTime(new Date(2026, 11, 16, 0, 9), "en-US")).toEqual({ time: "12:09", period: "AM" });
  });
  it("has no seconds", () => {
    expect(formatTime(at, "en-GB").time).toBe("14:05");
  });
  it("names the weekday and the day", () => {
    expect(formatWeekday(at, "en-US")).toBe("Wednesday");
    expect(formatDay(at, "en-US")).toBe("December 16");
    expect(formatDay(at, "en-GB")).toBe("16 December");
  });
});

describe("msToNextMinute", () => {
  it("counts to the next boundary", () => {
    expect(msToNextMinute(0)).toBe(60_000);
    expect(msToNextMinute(59_999)).toBe(1);
    expect(msToNextMinute(60_000 * 7 + 15_250)).toBe(44_750);
  });
});
