import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Vitest for the web workspace.
 *
 * `.mts` rather than `.ts` because neither package.json declares
 * `"type": "module"`, so a `.ts` config is loaded as CommonJS and Vite warns
 * about the ESM syntax in it.
 *
 * ## Environment is per file, not global
 *
 * Two kinds of test live here: pure logic (`lib/barcode.test.ts`), which
 * needs no DOM, and components, which do. Rather than paying for a jsdom
 * boot everywhere, each component suite opens with
 *
 *     // @vitest-environment jsdom
 *
 * which is the mechanism that survives Vitest's major versions — the
 * `environmentMatchGlobs` option this file first used no longer exists in
 * Vitest 5.
 *
 * No `@vitejs/plugin-react` and no JSX transform option: Vitest 5 transforms
 * TSX through oxc, which handles the automatic runtime without being asked.
 * (`tsconfig.json` says `jsx: "preserve"` because Next.js does the real
 * build's transform, and that stays correct.)
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    globals: false,
    restoreMocks: true,
    setupFiles: ["./vitest.setup.ts"],
  },
});
