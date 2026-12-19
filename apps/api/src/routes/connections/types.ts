import { z } from "zod";

export const connectionResultSchema = z.object({
  redirectURI: z.string(),
  type: z.enum(["redirect", "popup"]),
});

export const refreshResultSchema = z.object({
  success: z.boolean(),
  redirectURI: z.string().optional(),
  type: z.enum(["redirect", "popup"]).optional(),
});

export const providerOnlySchema = z.object({
  provider_id: z.string(),
});

export const createConnectionSchema = z.object({
  provider_id: z.string(),
  institution_id: z.string(),
});

export const reconnectSchema = z.object({
  provider_id: z.string(),
  institution_id: z.string(),
  account_id: z.string(),
});

export const refreshSchema = z.object({
  provider_id: z.string(),
  connection_id: z.string(),
});

export const syncSchema = z.object({
  account_id: z.string(),
});

export const apiKeyConnectionSchema = z.object({
  provider_id: z.string(),
  api_key: z.string().trim().min(8).max(255),
  api_secret: z
    .string()
    .trim()
    .min(8)
    .max(10_000)
    .optional()
    .describe(
      "Second half of the key: the secret of Trading 212, or the private key of an Enable Banking app",
    ),
});

export const apiKeyConnectionResultSchema = z.object({
  success: z.boolean(),
  accounts: z.number(),
  institutions: z.number(),
});

export type ConnectionResponse = {
  redirectURI: string;
  type: "redirect" | "popup";
};
