import "dotenv/config";
import { z } from "zod";

// Every runtime setting passes through here so the rest of the code never
// reads process.env directly. Missing or malformed values fail at boot.
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
});

export const config = schema.parse(process.env);
export const isProduction = config.NODE_ENV === "production";
