import { afterEach, describe, expect, it, vi } from "vitest";

import { selfFetch } from "../helpers";

const CLIENT_ID = "https://claude.ai/oauth/claude-code-client-metadata";
const REDIRECT_URI = "http://localhost:53682/callback";

/** Like `fetch` on Workers, which refuses `redirect: "error"` before it sends anything. */
function workersFetch(respond: () => Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const redirect = init?.redirect ?? (input instanceof Request ? input.redirect : "follow");
    if (redirect === "error") throw new TypeError("Invalid redirect value.");
    return respond();
  });
}

function authorize(clientId: string) {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: "read write",
    code_challenge: "jK_eGlfZcFBzBJ2Yq2L_FmYUxjEG6TWxcm6jYQLaWpc",
    code_challenge_method: "S256",
    resource: "http://localhost:8787/mcp",
    state: "test",
  });
  return selfFetch(`/api/auth/oauth2/authorize?${query}`, { redirect: "manual" });
}

describe("MCP clients that identify themselves with a metadata document", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends Claude Code to the sign-in page", async () => {
    const fetched = workersFetch(() =>
      Response.json({
        client_id: CLIENT_ID,
        client_name: "Claude Code",
        client_uri: "https://claude.ai",
        redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        application_type: "native",
        token_endpoint_auth_method: "none",
      }),
    );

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
});
