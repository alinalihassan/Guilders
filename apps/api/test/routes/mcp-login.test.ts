import { createHash } from "node:crypto";

import {
  CLIENT_CAPABILITIES_META_KEY,
  CLIENT_INFO_META_KEY,
  PROTOCOL_VERSION_META_KEY,
} from "@modelcontextprotocol/server";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { app } from "../../src/app";
import { handleMcp } from "../../src/mcp/handler";
import { authedFetch, resetTestDb, selfFetch, signUpTestUser, TEST_ORIGIN } from "../helpers";

const CLIENT_ID = "https://claude.ai/oauth/claude-code-client-metadata";
const REDIRECT_URI = "http://localhost:53682/callback";
const CODE_VERIFIER = "a-code-verifier-that-is-at-least-43-characters-long";
const CLAUDE_CODE = {
  client_id: CLIENT_ID,
  client_name: "Claude Code",
  client_uri: "https://claude.ai",
  redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  application_type: "native",
  token_endpoint_auth_method: "none",
};

/** Like `fetch` on Workers, which refuses `redirect: "error"` before it sends anything. */
function workersFetch(respond: () => Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, { ...init, redirect: "manual" });
    if (request.url.startsWith(TEST_ORIGIN)) return app.fetch(request);
    const redirect = init?.redirect ?? (input instanceof Request ? input.redirect : "follow");
    if (redirect === "error") throw new TypeError("Invalid redirect value.");
    return respond();
  });
}

function authorize(clientId: string, token?: string) {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: "read write",
    code_challenge: createHash("sha256").update(CODE_VERIFIER).digest("base64url"),
    code_challenge_method: "S256",
    resource: "http://localhost:8787/mcp",
    state: "test",
  });
  const path = `/api/auth/oauth2/authorize?${query}`;
  return token
    ? authedFetch(path, token, { redirect: "manual" })
    : selfFetch(path, { redirect: "manual" });
}

describe("MCP clients that identify themselves with a metadata document", () => {
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => resetTestDb());

  it("sends Claude Code to the sign-in page", async () => {
    const fetched = workersFetch(() => Response.json(CLAUDE_CODE));

    const res = await authorize(CLIENT_ID);

    expect(fetched).toHaveBeenCalled();
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("/oauth/sign-in");
  });

  it("doesn't follow a document that redirects", async () => {
    const fetched = workersFetch(
      () => new Response(null, { status: 302, headers: { location: "https://example.com/" } }),
    );

    const res = await authorize("https://client.example.org/metadata");

    expect(fetched).toHaveBeenCalledTimes(1);
    expect(res.headers.get("location") ?? "").not.toContain("/oauth/sign-in");
    expect(await res.text()).toContain("HTTP 302");
  });

  it("lets Claude Code in after the user allows it", async () => {
    workersFetch(() => Response.json(CLAUDE_CODE));
    const { token } = await signUpTestUser();

    const asked = await authorize(CLIENT_ID, token);
    const consentUrl = new URL(asked.headers.get("location") ?? "", TEST_ORIGIN);
    expect(consentUrl.pathname).toBe("/oauth/consent");

    const page = await selfFetch(consentUrl.pathname + consentUrl.search, { redirect: "manual" });
    const shown = new URL(page.headers.get("location") ?? "").searchParams;
    expect(shown.get("client_name")).toBe("Claude Code");
    expect(shown.getAll("oauth_query")).toHaveLength(1);

    const allowed = await authedFetch("/api/auth/oauth2/consent", token, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3002" },
      body: JSON.stringify({
        accept: true,
        scope: "read write",
        oauth_query: shown.get("oauth_query"),
      }),
    });
    const answer = (await allowed.json()) as { url?: string; redirect_uri?: string };
    expect(allowed.status, JSON.stringify(answer)).toBe(200);
    const back = new URL(answer.redirect_uri ?? answer.url ?? "");
    expect(back.origin + back.pathname).toBe(REDIRECT_URI);

    const exchanged = await selfFetch("/api/auth/oauth2/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: back.searchParams.get("code") ?? "",
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
        code_verifier: CODE_VERIFIER,
        resource: `${TEST_ORIGIN}/mcp`,
      }),
    });
    const tokens = (await exchanged.json()) as { access_token: string };
    expect(exchanged.status, JSON.stringify(tokens)).toBe(200);

    const tools = await handleMcp(
      new Request(`${TEST_ORIGIN}/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2026-07-28",
          "Mcp-Method": "tools/list",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {
            _meta: {
              [PROTOCOL_VERSION_META_KEY]: "2026-07-28",
              [CLIENT_CAPABILITIES_META_KEY]: {},
              [CLIENT_INFO_META_KEY]: { name: "test", version: "1.0.0" },
            },
          },
        }),
      }),
    );
    expect(tools.status).toBe(200);
    expect(await tools.text()).toContain("get_accounts");
  });
});
