import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const platform = process.platform;
const expected = platform === "darwin"
  ? join(root, "src-tauri", "resources", "macos", "libpdfium.dylib")
  : platform === "win32"
    ? join(root, "src-tauri", "resources", "windows", "pdfium.dll")
    : null;

if (!expected) {
  console.log(`Skipping native release resource check on ${platform}`);
  process.exit(0);
}

if (!existsSync(expected) || statSync(expected).size === 0) {
  throw new Error(`Missing or empty platform resource: ${expected}`);
}

const config = JSON.parse(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8"));
const configuredResources = Object.keys(config.bundle?.resources ?? {});
const requiredResource = platform === "darwin"
  ? "resources/macos/libpdfium.dylib"
  : "resources/windows/pdfium.dll";
if (!configuredResources.includes(requiredResource)) {
  throw new Error(`Tauri bundle does not declare ${requiredResource}`);
}

console.log(`Release resources OK for ${platform}: ${expected}`);
