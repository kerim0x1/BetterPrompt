import { execFileSync } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs"
import { availableParallelism, homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { writeNotices } from "./notices.mjs"

if (process.platform !== "win32") throw new Error("Run the installer build on Windows.")
const root = fileURLToPath(new URL("../", import.meta.url))
process.chdir(root)
const target = "x86_64-pc-windows-msvc"
const { version, productName } = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"))
const cargoDir = join(root, ".local", "setup-target")
const buildDir = join(cargoDir, target, "release")
const out = join(root, "release", productName + "-Setup-" + version + "-x64.exe")
mkdirSync(cargoDir, { recursive: true })
mkdirSync("release", { recursive: true })
writeNotices(target, ".local/setup-notices.txt")

// Keep this build independent of the running portable version. Do not ship
// the developer's user profile path in Rust diagnostics or the PE debug entry.
const env = {
  ...process.env,
  BETTERPROMPT_DISTRIBUTION: "1",
  CARGO_TARGET_DIR: cargoDir,
  CARGO_BUILD_JOBS: String(Math.min(8, availableParallelism())),
  CARGO_ENCODED_RUSTFLAGS: [
    "--remap-path-prefix=" + homedir() + "=~",
    "--remap-path-prefix=" + process.cwd() + "=BetterPrompt",
    "-Clink-arg=/PDBALTPATH:%_PDB%",
  ].join("\x1f"),
}
execFileSync(process.execPath, [
  "node_modules/@tauri-apps/cli/tauri.js", "build", "--ci", "--bundles", "nsis",
  "--config", "src-tauri/tauri.setup.conf.json", "--target", target, "--", "--locked",
], { env, stdio: "inherit" })

const installer = join(buildDir, "bundle", "nsis", productName + "_" + version + "_x64-setup.exe")
const privateFile = ".local/deepgram.dpapi"
const privateBlob = existsSync(privateFile) ? readFileSync(privateFile) : null
for (const path of [join(buildDir, productName + ".exe"), installer, ".local/setup-notices.txt"]) {
  const bytes = readFileSync(path)
  if (privateBlob?.length && bytes.includes(privateBlob)) {
    throw new Error("Personal credential detected in distribution files.")
  }
  for (const prefix of [homedir(), homedir().replaceAll("\\", "/")]) {
    if (bytes.includes(prefix) || bytes.includes(Buffer.from(prefix, "utf16le"))) {
      throw new Error("Local user directory detected in distribution files.")
    }
  }
}
copyFileSync(installer, out)
console.log("Setup " + out)
