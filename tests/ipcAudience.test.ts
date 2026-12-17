import { describe, expect, it } from "vitest";
import { channelAudience, IPC, isWidgetChannel, mayUse } from "../shared/ipc";

describe("channel audience", () => {
  it("a main-only channel", () => {
    expect(channelAudience("editor:save-as")).toBe("main");
    expect(mayUse("main", "data:create")).toBe(true);
    expect(mayUse("widget", "data:create")).toBe(false);
  });
  it("a both channel", () => {
    expect(channelAudience("timer:get")).toBe("both");
    expect(mayUse("main", "timer:get")).toBe(true);
    expect(mayUse("widget", "timer:get")).toBe(true);
  });
  it("a widget-only channel", () => {
    expect(channelAudience("widgets:self")).toBe("widget");
    expect(mayUse("widget", "widgets:self")).toBe(true);
    expect(mayUse("main", "widgets:self")).toBe(false);
    expect(mayUse("widget", "widgets:update")).toBe(false);
  });
  it("an unknown channel is refused for everyone", () => {
    expect(mayUse("main", "nope:nope")).toBe(false);
    expect(mayUse("widget", "toString")).toBe(false);
    expect(isWidgetChannel("nope:nope")).toBe(false);
  });
  it("lists exactly the widget-flagged channels", () => {
    const flagged = (Object.entries(IPC) as [string, { widget?: unknown }][])
      .filter(([, s]) => s.widget).map(([n]) => n).sort();
    expect(flagged).toEqual([
      "data:changed", "data:list", "data:update", "log:write", "news:changed", "news:list", "news:open",
      "settings:changed", "settings:get",
      "system:info", "system:sample", "system:subscribe", "system:unsubscribe",
      "timer:changed", "timer:get", "timer:pause", "timer:reset", "timer:resume", "timer:start",
      "widgets:open-main", "widgets:self", "widgets:self-changed", "widgets:show-menu",
    ]);
  });
  it("widget-only channels are exactly the four widget-side ones", () => {
    const only = Object.entries(IPC).filter(([n]) => channelAudience(n) === "widget").map(([n]) => n).sort();
    expect(only).toEqual(["widgets:open-main", "widgets:self", "widgets:self-changed", "widgets:show-menu"]);
  });
});
