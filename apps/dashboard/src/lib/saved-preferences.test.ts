import { describe, expect, it, vi } from "vitest";

// Only the cookie itself is tested here, without a request.
vi.mock("@tanstack/react-start/server", () => ({ getRequest: vi.fn() }));

import { parsePreferences, preferencesCookie } from "./store/saved-preferences";

describe("saved preferences", () => {
  const closed = { amountsHidden: true, sidebarCollapsed: true, setupDismissed: false };

  it("reads back what it wrote, between other cookies", () => {
    const pair = preferencesCookie(closed).split(";")[0]!;
    expect(parsePreferences(`a=1; ${pair}; b=2`)).toEqual(closed);
  });

  it("ignores anything else", () => {
    expect(parsePreferences("a=1; not-guilders-ui=1")).toBeNull();
    expect(parsePreferences("guilders-ui=%7Bbroken")).toBeNull();
    expect(
      parsePreferences(`guilders-ui=${encodeURIComponent('{"amountsHidden":"yes"}')}`),
    ).toEqual({
      amountsHidden: false,
      sidebarCollapsed: false,
      setupDismissed: false,
    });
  });
});
