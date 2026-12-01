import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Atlas serves this stylesheet as a text resource; do not replace it
    // with Vitest's default empty CSS stub when testing the real route.
    css: { include: [/src\/research\/atlas\.css/] },
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
});
