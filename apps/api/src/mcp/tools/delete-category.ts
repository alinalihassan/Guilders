import * as z from "zod/v4";

import { createDb } from "../../lib/db";
import { deleteCategory } from "../../lib/edit-categories";
import { makeTextPayload, type McpToolDefinition } from "./types";

type DeleteCategoryInput = {
  id: number;
};

export const deleteCategoryTool: McpToolDefinition<DeleteCategoryInput> = {
  name: "delete_category",
  description:
    "Delete a category. Its transactions and subcategories move to the parent category; without a parent the transactions go back to needing a category.",
  requiredScope: "write",
  inputSchema: {
    id: z.number().int(),
  },
  handler: async ({ id }, { userId }) => {
    try {
      const db = createDb();

      const existing = await db.query.category.findFirst({
        where: {
          id,
          user_id: userId,
        },
      });

      if (!existing) {
        return {
          isError: true,
          content: [{ type: "text", text: "Category not found or does not belong to user." }],
        };
      }

      await deleteCategory(db, userId, existing);

      return makeTextPayload({
        userId,
        success: true,
        message: `Category ${id} deleted successfully.`,
      });
    } catch (error) {
      console.error("MCP delete_category failed:", error);
      return {
        isError: true,
        content: [{ type: "text", text: "Failed to delete category." }],
      };
    }
  },
};
