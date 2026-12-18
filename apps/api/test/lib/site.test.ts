import { describe, expect, it } from "vitest";

import { sharedDomain } from "../../src/lib/site";
import { selfFetch } from "../helpers";

describe("addresses", () => {
  it.each([
    ["https://guilders.app", "https://dashboard.guilders.app", "guilders.app"],
    ["https://api.money.example.co.uk", "https://money.example.co.uk", "money.example.co.uk"],
    ["https://api.example.com", "https://money.example.com:8443", "example.com"],
    ["http://localhost:3000", "http://localhost:3002", null],
    ["http://192.168.1.20:3000", "http://192.168.1.21:3002", null],
    ["https://api.duckdns.org", "https://money.duckdns.org", null],
    ["https://api.me.duckdns.org", "https://me.duckdns.org", "me.duckdns.org"],
    ["https://one.co.uk", "https://two.co.uk", null],
    ["https://one.com", "https://two.com", null],
  ])("%s and %s share %s", (backend, dashboard, shared) => {
    expect(sharedDomain(backend, dashboard)).toBe(shared);
  });

  it("only lets our own pages use the login", async () => {
    const preflight = async (origin: string) =>
      (
        await selfFetch("/api/account", {
          method: "OPTIONS",
          headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
        })
      ).headers;
    const own = await preflight(process.env.DASHBOARD_URL!);
    expect(own.get("access-control-allow-origin")).toBe(process.env.DASHBOARD_URL);
    expect(own.get("access-control-allow-credentials")).toBe("true");
    const other = await preflight("https://evil.example");
    expect(other.get("access-control-allow-origin")).toBe("*");
    expect(other.get("access-control-allow-credentials")).toBeNull();
  });
});
