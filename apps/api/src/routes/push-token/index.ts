import { Hono } from "hono";
import { z } from "zod";

import { documented, jsonError, successSchema, validate } from "../../lib/http";
import { isPushToken, removePushToken, savePushToken } from "../../lib/push";
import { requireAuth, type AuthEnv } from "../../middleware/auth";
import { errorSchema } from "../../utils/error";

const deviceSchema = z.object({
  token: z.string().max(255),
  platform: z.enum(["ios", "android"]),
  show_amounts: z.boolean().default(true),
});

export const pushTokenRoutes = new Hono<AuthEnv>()
  .use(requireAuth)
  .put(
    "/",
    documented({
      tags: ["Notifications"],
      summary: "Register a device",
      description:
        "Send notifications about new payments to a phone. `token` is its Expo push token. Call it again to change `show_amounts`.",
      responses: { 200: successSchema, 400: errorSchema },
    }),
    validate("json", deviceSchema),
    async (c) => {
      const device = c.req.valid("json");
      if (!isPushToken(device.token)) return jsonError(c, 400, "Not an Expo push token");
      await savePushToken(c.get("db"), c.get("user").id, device);
      return c.json({ success: true }, 200);
    },
  )
  .delete(
    "/",
    documented({
      tags: ["Notifications"],
      summary: "Forget a device",
      description: "Stop sending notifications to a phone.",
      responses: { 200: successSchema },
    }),
    validate("json", deviceSchema.pick({ token: true })),
    async (c) => {
      await removePushToken(c.get("db"), c.get("user").id, c.req.valid("json").token);
      return c.json({ success: true }, 200);
    },
  );
