import { defineConfig } from "drizzle-kit";
import { databaseUrl } from "./src/db/location";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "sqlite",
  dbCredentials: {
    url: databaseUrl(),
  },
});
