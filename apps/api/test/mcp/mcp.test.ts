import {
  CLIENT_CAPABILITIES_META_KEY,
  CLIENT_INFO_META_KEY,
  PROTOCOL_VERSION_META_KEY,
} from "@modelcontextprotocol/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { app } from "../../src/app";
import { getAuth } from "../../src/lib/auth";
import { handleMcp } from "../../src/mcp/handler";
import { createTestUserWithAccount, resetTestDb, TEST_ORIGIN, uniqueTestEmail } from "../helpers";

const MCP_PROTOCOL_VERSION = "2026-07-28";

const mcpMeta = {
  [PROTOCOL_VERSION_META_KEY]: MCP_PROTOCOL_VERSION,
  [CLIENT_CAPABILITIES_META_KEY]: {},
  [CLIENT_INFO_META_KEY]: { name: "test-client", version: "1.0.0" },
};

async function parseMcpResponse(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.startsWith("event:") || text.includes("\ndata:")) {
    const dataLine = text.split(/\r?\n/).find((line) => line.startsWith("data:"));
    if (!dataLine) {
      throw new Error(`SSE response missing data field: ${text.slice(0, 200)}`);
    }
    return JSON.parse(dataLine.slice("data:".length).trim());
  }
  return JSON.parse(text);
}

function mcpRequest(body: object, headers?: Record<string, string>): Request {
  const method = typeof body === "object" && body && "method" in body ? String(body.method) : "";
  return new Request(`${TEST_ORIGIN}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": MCP_PROTOCOL_VERSION,
      ...(method ? { "Mcp-Method": method } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function interceptBackendFetch(): () => void {
  const originalFetch = globalThis.fetch;
  const spy = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation((input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith(TEST_ORIGIN)) {
        const request = input instanceof Request ? input : new Request(url, init);
        return app.fetch(request) as Promise<Response>;
      }
      return originalFetch(input, init) as Promise<Response>;
    });
  return () => spy.mockRestore();
}

async function signMcpAccessToken(userId: string, scope = "read write"): Promise<string> {
  const signed = await getAuth().api.signJWT({
    body: {
      payload: {
        sub: userId,
        // The app it was given to, as in every token the API hands out.
        azp: "test-client",
        aud: `${TEST_ORIGIN}/mcp`,
        iss: `${TEST_ORIGIN}/api/auth`,
        scope,
      },
    },
  });
  return signed.token;
}

describe("MCP endpoint", () => {
  let userId: string;

  beforeAll(async () => {
    interceptBackendFetch();
    const result = await createTestUserWithAccount({
      email: uniqueTestEmail("mcp"),
      account: { name: "MCP Test Account", value: "2500" },
    });
    userId = result.userId;
  });

  afterAll(async () => {
    await resetTestDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    interceptBackendFetch();
  });

  describe("unauthenticated", () => {
    it("POST /mcp without auth returns 401 with WWW-Authenticate", async () => {
      const req = mcpRequest({
        jsonrpc: "2.0",
        method: "server/discover",
        params: { _meta: mcpMeta },
        id: 1,
      });

      const res = await handleMcp(req);
      expect(res.status).toBe(401);

      const wwwAuth = res.headers.get("WWW-Authenticate");
      expect(wwwAuth).toContain("Bearer");
      expect(wwwAuth).toContain("oauth-protected-resource");
    });

    it("POST /mcp with invalid token returns 401", async () => {
      const req = mcpRequest(
        {
          jsonrpc: "2.0",
          method: "server/discover",
          params: { _meta: mcpMeta },
          id: 1,
        },
        { Authorization: "Bearer invalid-token" },
      );

      const res = await handleMcp(req);
      expect(res.status).toBe(401);
    });
  });

  describe("authenticated", () => {
    it("POST /mcp server/discover succeeds with valid token", async () => {
      const token = await signMcpAccessToken(userId);
      const req = mcpRequest(
        {
          jsonrpc: "2.0",
          method: "server/discover",
          params: { _meta: mcpMeta },
          id: 1,
        },
        { Authorization: `Bearer ${token}` },
      );

      const res = await handleMcp(req);
      expect(res.status).toBe(200);

      const body = (await parseMcpResponse(res)) as {
        jsonrpc: string;
        result: {
          supportedVersions: string[];
          _meta?: { "io.modelcontextprotocol/serverInfo"?: { name: string } };
        };
        id: number;
      };
      expect(body.jsonrpc).toBe("2.0");
      expect(body.result.supportedVersions).toContain(MCP_PROTOCOL_VERSION);
      expect(body.result._meta?.["io.modelcontextprotocol/serverInfo"]?.name).toBe(
        "guilders-mcp-server",
      );
      expect(body.id).toBe(1);
    });

    it("POST /mcp tools/list returns available tools", async () => {
      const token = await signMcpAccessToken(userId);

      const listReq = mcpRequest(
        {
          jsonrpc: "2.0",
          method: "tools/list",
          params: { _meta: mcpMeta },
          id: 2,
        },
        { Authorization: `Bearer ${token}` },
      );

      const res = await handleMcp(listReq);
      expect(res.status).toBe(200);

      const body = (await parseMcpResponse(res)) as {
        result: { tools: { name: string }[] };
      };
      expect(body.result.tools.length).toBeGreaterThan(0);

      const toolNames = body.result.tools.map((t) => t.name);
      expect(toolNames).toContain("get_accounts");
      expect(toolNames).toContain("get_transactions");
    });

    it("keeps a category set by an assistant and reports it in search and cash flow", async () => {
      const token = await signMcpAccessToken(userId);
      const call = async (name: string, args: object) => {
        const res = await handleMcp(
          mcpRequest(
            {
              jsonrpc: "2.0",
              method: "tools/call",
              params: { name, arguments: args, _meta: mcpMeta },
              id: 3,
            },
            { Authorization: `Bearer ${token}`, "Mcp-Name": name },
          ),
        );
        const body = (await parseMcpResponse(res)) as {
          result: { isError?: boolean; content: { text: string }[] };
        };
        expect(body.result.isError, JSON.stringify(body)).toBeFalsy();
        return JSON.parse(body.result.content[0]!.text);
      };

      const { accounts } = await call("get_accounts", {});
      const { category } = await call("create_category", {
        name: "Pottery",
        classification: "expense",
      });
      const { transaction } = await call("create_transaction", {
        account_id: accounts[0].id,
        amount: -40,
        currency: accounts[0].currency,
        timestamp: "2026-11-10T00:00:00.000Z",
        description: "Clay and glaze",
      });
      const updated = await call("update_transaction", {
        id: transaction.id,
        category_id: category.id,
      });
      expect(updated.transaction).toMatchObject({
        category_id: category.id,
        category_source: "user",
      });
      expect(updated.transaction.reviewed_at).not.toBeNull();

      const search = await call("search_transactions", { q: "clay" });
      expect(search.total).toBe(1);
      expect(search.items[0]).toMatchObject({ category_id: category.id });

      const flow = await call("get_cash_flow", { from: "2026-11-01", to: "2026-11-30" });
      expect(flow.spending_categories).toContainEqual(
        expect.objectContaining({ id: category.id, count: 1 }),
      );

      await call("delete_category", { id: category.id });
      const after = await call("search_transactions", { q: "clay", needs_category: true });
      expect(after.total).toBe(1);
    });
  });
});
