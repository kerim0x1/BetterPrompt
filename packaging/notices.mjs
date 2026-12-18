import { execFileSync } from "node:child_process"
import { dirname, join } from "node:path"
import { readFileSync, readdirSync, writeFileSync } from "node:fs"

// Keep the notices aligned with the actual dependency versions. Several crates
// ship their license at the repository root, outside the downloaded package.
export function writeNotices(target, output) {
  const crates = JSON.parse(execFileSync("cargo", [
    "metadata", "--locked", "--format-version", "1", "--filter-platform", target,
    "--manifest-path", "src-tauri/Cargo.toml",
  ], { encoding: "utf8", maxBuffer: 48 * 1024 * 1024 })).packages

  const tauriDir = dirname(crates.find(pkg => pkg.name === "tauri").manifest_path)
  const fallback = {
    "alloc-stdlib": "packaging/notices/alloc-stdlib.txt",
    "selectors": "packaging/notices/MPL-2.0.txt",
    "tauri-plugin": join(tauriDir, "LICENSE-MIT"),
    "webview2-com": "packaging/notices/webview2-rs.txt",
    "webview2-com-macros": "packaging/notices/webview2-rs.txt",
    "webview2-com-sys": "packaging/notices/webview2-rs.txt",
  }
  const groups = new Map()
  function collect(name, version, dir, url) {
    const files = readdirSync(dir, { withFileTypes: true })
      .filter(f => f.isFile() && /^(licen[sc]e|copying|notice|copyright|unlicense|ofl)\b/i.test(f.name))
      .map(f => join(dir, f.name)).sort()
    if (!files.length && fallback[name]) files.push(fallback[name])
    if (!files.length) throw new Error("Missing license text for " + name)

    for (const file of files) {
      const license = readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim()
      if (!groups.has(license)) groups.set(license, [])
      groups.get(license).push(name + " " + version + "  " + url)
    }
  }

  for (const [dir, pkg] of Object.entries(JSON.parse(readFileSync("package-lock.json", "utf8")).packages)) {
    if (!dir || pkg.dev) continue
    const name = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).name
    collect(name, pkg.version, dir, "https://www.npmjs.com/package/" + name + "/v/" + pkg.version)
  }
  for (const pkg of crates.filter(p => p.source)) {
    collect(pkg.name, pkg.version, dirname(pkg.manifest_path),
      "https://crates.io/crates/" + pkg.name + "/" + pkg.version)
  }
  const sections = ["BetterPrompt | Third-party software and source locations"]
  for (const [license, packages] of groups) {
    sections.push(packages.sort().join("\n") + "\n\n" + license)
  }
  writeFileSync(output, sections.join("\n\n" + "-".repeat(72) + "\n\n") + "\n")
}
