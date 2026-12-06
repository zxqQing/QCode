import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin") {
  console.error("The macOS DMG build must run on macOS.");
  process.exit(1);
}

const architecture = { arm64: "arm64", x64: "x86_64" }[process.arch];
if (!architecture) {
  console.error("Use an arm64 or x64 build of Node.js.");
  process.exit(1);
}

const desktopRoot = fileURLToPath(new URL("../", import.meta.url));
const backendRoot = join(desktopRoot, "..", "QCode");
const backendBundle = join(desktopRoot, "backend");
const runtimeRoot = join(desktopRoot, "out", "macos-runtime");

const javaHome = process.env.QCODE_JAVA_HOME || process.env.JAVA_HOME ||
  spawnSync("/usr/libexec/java_home", ["-F", "-v", "21", "-a", architecture], { encoding: "utf8" }).stdout?.trim();
const java = join(javaHome || "", "bin", "java");
const jlink = join(javaHome || "", "bin", "jlink");
const jmods = join(javaHome || "", "jmods");
const release = join(javaHome || "", "release");
if (!javaHome) {
  throw new Error(`Set QCODE_JAVA_HOME to a macOS JDK 21 matching Node.js (${architecture}).`);
}
const missing = [java, jlink, join(jmods, "java.base.jmod"), release].filter((file) => !existsSync(file));
if (missing.length) {
  throw new Error(`The JDK at ${javaHome} is missing: ${missing.join(", ")}`);
}
if (!/^JAVA_VERSION="21(?:[.+-]|")/m.test(readFileSync(release, "utf8"))) {
  throw new Error(`Set QCODE_JAVA_HOME to JDK 21. The JDK at ${javaHome} has a different version.`);
}
const javaArchitectures = execFileSync("lipo", ["-archs", java], { encoding: "utf8" }).trim().split(/\s+/);
if (!javaArchitectures.includes(architecture)) {
  throw new Error(`Node.js needs a ${architecture} JDK. Found ${javaArchitectures.join(", ")} at ${javaHome}.`);
}

execFileSync("mvn", ["-B", "-DskipTests", "clean", "package"], {
  cwd: backendRoot,
  env: { ...process.env, JAVA_HOME: javaHome, PATH: `${join(javaHome, "bin")}:${process.env.PATH}` },
  stdio: "inherit"
});
const targetRoot = join(backendRoot, "target");
const jars = readdirSync(targetRoot).filter((name) => /^qcode-.+\.jar$/.test(name));
if (jars.length !== 1) {
  throw new Error(`Expected one QCode backend JAR in ${targetRoot} after packaging.`);
}
mkdirSync(backendBundle, { recursive: true });
copyFileSync(join(targetRoot, jars[0]), join(backendBundle, "qcode.jar"));

mkdirSync(join(desktopRoot, "out"), { recursive: true });
rmSync(runtimeRoot, { force: true, recursive: true });
const modules = ["java.se", "jdk.charsets", "jdk.crypto.ec", "jdk.localedata", "jdk.management", "jdk.security.auth", "jdk.unsupported", "jdk.zipfs"];
execFileSync(jlink, [
  "--module-path", jmods,
  "--add-modules", modules.join(","),
  "--output", runtimeRoot,
  "--strip-debug", "--no-header-files", "--no-man-pages", "--compress=2"
], { stdio: "inherit" });
execFileSync(join(runtimeRoot, "bin", "java"), ["-version"], { stdio: "inherit" });
