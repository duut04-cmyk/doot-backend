import { config as loadDotenv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Loads `.env` then `.env.shiprocket-dedicated-test` (overrides) when present.
 * Call before importing env-backed modules in dedicated test CLIs.
 */
export function loadShiprocketDedicatedTestDotenv(): {
  loadedDedicatedFile: boolean;
  dedicatedPath: string;
} {
  const cwd = process.cwd();
  const basePath = resolve(cwd, ".env");
  const dedicatedPath = resolve(cwd, ".env.shiprocket-dedicated-test");

  loadDotenv({ path: basePath, override: false });
  const loadedDedicatedFile = existsSync(dedicatedPath);
  if (loadedDedicatedFile) {
    loadDotenv({ path: dedicatedPath, override: true });
  }

  return { loadedDedicatedFile, dedicatedPath };
}
