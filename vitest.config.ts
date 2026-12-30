import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const adminPanelSrc = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../admin-panel/src",
);

const isolatedTestDotenvPlugin = {
  name: "isolated-test-dotenv",
  enforce: "pre" as const,
  resolveId(source: string) {
    if (source === "dotenv") {
      return "\0isolated-test-dotenv";
    }
    return null;
  },
  load(id: string) {
    if (id === "\0isolated-test-dotenv") {
      return [
        "export function config() {",
        "  return { parsed: {} };",
        "}",
        "export default { config() { return { parsed: {} }; } };",
      ].join("\n");
    }
    return null;
  },
};

export default defineConfig({
  envDir: false,
  plugins: [isolatedTestDotenvPlugin],
  resolve: {
    alias: {
      "@": adminPanelSrc,
    },
  },
  test: {
    environment: "node",
    server: {
      deps: {
        inline: ["dotenv"],
      },
    },
    env: {
      NODE_ENV: "test",
      MSG91_ENABLED: "false",
      SMS_PROVIDER: "mock",
    },
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.ts"],
  },
});
