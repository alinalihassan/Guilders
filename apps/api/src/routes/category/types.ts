import { z } from "zod";

import type { Category as DbCategory, InsertCategory } from "../../db/schema/categories";

/** An amount above zero, or null for no budget. */
export const monthlyBudgetSchema = z
  .string()
  .regex(/^\d{1,12}(\.\d{1,4})?$/)
  .refine((value) => Number(value) > 0, "Must be more than zero")
  .nullable();

export const createCategorySchema = z.object({
  name: z.string().min(1).max(100),
  parent_id: z.number().int().nullable().optional(),
  color: z.string().min(4).max(7).optional(),
  icon: z.string().min(1).max(100).nullable().optional(),
  classification: z.enum(["income", "expense"]).optional(),
  monthly_budget: monthlyBudgetSchema.optional(),
});

export type Category = DbCategory;
export type Categories = Category[];
export type CategoryInsert = Omit<InsertCategory, "id" | "user_id" | "created_at" | "updated_at">;
