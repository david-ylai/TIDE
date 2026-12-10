import { defineConfig } from "vite";
import { buildIdentity } from "./scripts/battle-build-identity.mjs";

export default defineConfig({
  define: { __IDLEARMY_BUILD__: JSON.stringify(buildIdentity()) },
  server: {
    host: "127.0.0.1",
    port: 5173
  }
});
