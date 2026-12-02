import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Real data from `npm run wrapped` (gitignored) if it exists, demo data otherwise.
const real = fileURLToPath(new URL("./src/data/wrapped.json", import.meta.url));
const example = fileURLToPath(new URL("./src/data/example.json", import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "wrapped-data": existsSync(real) ? real : example },
  },
  server: { host: "127.0.0.1" },
  preview: { host: "127.0.0.1" },
});
