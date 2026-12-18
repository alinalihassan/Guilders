import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import type { Database } from "../../lib/db";
import { ServiceError } from "../../lib/service-error";
import type { McpScope } from "../scopes";

export type McpToolContext = {
  userId: string;
};

/** Resource with inline text (e.g. small document). */
export type McpResourceWithText = {
  uri: string;
  mimeType?: string;
  text: string;
};

/** Resource with inline blob (e.g. base64 file). MCP SDK requires blob when present. */
export type McpResourceWithBlob = {
  uri: string;
  mimeType?: string;
  blob: string;
};

export type McpContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "resource"; resource: McpResourceWithText }
  | { type: "resource"; resource: McpResourceWithBlob };

export type McpToolResult = {
  isError?: boolean;
  content: McpContentBlock[];
};

export const makeTextPayload = (payload: Record<string, unknown> | string): McpToolResult => ({
  content: [
    {
      type: "text",
      text: JSON.stringify(payload, null, 2),
    },
  ],
});

/** Says what went wrong when the assistant can do something about it, and only logs the rest. */
export async function attempt(
  action: string,
  run: () => Promise<McpToolResult>,
): Promise<McpToolResult> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ServiceError) {
      return { isError: true, content: [{ type: "text", text: error.message }] };
    }
    console.error(`[mcp] failed to ${action}`, error);
    return { isError: true, content: [{ type: "text", text: `Failed to ${action}.` }] };
  }
}

/** The currency totals are reported in. */
export async function userCurrency(db: Database, userId: string): Promise<string> {
  const row = await db.query.user.findFirst({
    where: { id: userId },
    columns: { currency: true },
  });
  return row?.currency ?? "EUR";
}

export type McpToolDefinition<TInput extends Record<string, unknown> = Record<string, unknown>> = {
  name: string;
  description: string;
  requiredScope: McpScope;
  inputSchema: Record<string, z.ZodTypeAny>;
  handler: (input: TInput, context: McpToolContext) => Promise<McpToolResult>;
};

export const registerMcpTool = <TInput extends Record<string, unknown>>(
  server: McpServer,
  tool: McpToolDefinition<TInput>,
  context: McpToolContext,
) => {
  server.registerTool(
    tool.name,
    {
      description: tool.description,
      inputSchema: z.object(tool.inputSchema),
    },
    async (input) => tool.handler(input as TInput, context),
  );
};
