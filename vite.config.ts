import { defineConfig } from "vite";
import { originalUi } from "./scripts/original-ui.mjs";
import { buildIdentity } from "./scripts/battle-build-identity.mjs";
import { readPlaytestRelease } from "./scripts/idlearmy-playtest-release.mjs";

export default defineConfig({
  plugins:[{name:"v43-original-ui",
    resolveId(id){if(id==="virtual:trial-ui")return "\0"+id},
    load(id){if(id==="\0virtual:trial-ui")return originalUi()}
  }],
  define: {
    __IDLEARMY_BUILD__: JSON.stringify(buildIdentity()),
    __IDLEARMY_PLAYTEST__: JSON.stringify(readPlaytestRelease()),
  },
  server: {
    host: "127.0.0.1",
    port: 5173
  }
});
