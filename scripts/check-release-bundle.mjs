import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const targetRoot = join(process.cwd(), "src-tauri", "target");
const profile = process.env.TAURI_PROFILE ?? "release";
const platform = process.platform;
const directories = platform === "darwin" ? ["dmg", "macos"] : platform === "win32" ? ["msi", "nsis"] : [];
if (directories.length === 0) {
  console.log(`Skipping installer bundle check on ${platform}`);
  process.exit(0);
}

const releaseRoots = [join(targetRoot, profile, "bundle")];
if (existsSync(targetRoot)) {
  for (const entry of readdirSync(targetRoot, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== "release" && entry.name !== "debug") {
      releaseRoots.push(join(targetRoot, entry.name, profile, "bundle"));
    }
  }
}
const artifacts = releaseRoots.flatMap((bundleRoot) => directories.flatMap((directory) => {
  const path = join(bundleRoot, directory);
  if (!existsSync(path)) return [];
  return readdirSync(path).map((name) => join(path, name));
})).filter((path) => {
  const stats = statSync(path);
  return profile === "debug" ? stats.isDirectory() : stats.isFile();
});

const expectedExtension = profile === "debug" ? ".app" : platform === "darwin" ? ".dmg" : ".msi";
if (!artifacts.some((path) => path.toLowerCase().endsWith(expectedExtension))) {
  throw new Error(`No ${expectedExtension} installer found under ${targetRoot}`);
}
console.log(`Release bundle OK for ${platform}: ${artifacts.join(", ")}`);
