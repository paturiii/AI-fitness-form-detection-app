const { execFile, execFileSync } = require("node:child_process");
const { promisify } = require("node:util");
const execFileAsync = promisify(execFile);
const { existsSync } = require("node:fs");
const { createRequire } = require("node:module");
const { join } = require("node:path");

const fromExpo = createRequire(require.resolve("expo/package.json"));
const cli = fromExpo.resolve("@expo/cli");

// Expo CLI 55 looks for Simulator.app even when simctl has a booted device.
// Keep this adapter local to the dev server until we upgrade to a CLI with Device Hub support.
function supportDeviceHub() {
  if (process.platform !== "darwin" || !fromExpo("@expo/cli/package.json").version.startsWith("55.")) return;
  let developer;
  try {
    developer = execFileSync("xcode-select", ["-p"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return; // Let Expo report missing Xcode tools when iOS is requested.
  }
  const hub = join(developer, "../Applications/DeviceHub.app");
  if (!existsSync(hub) || existsSync(join(developer, "Applications/Simulator.app"))) return;

  const { SimulatorAppPrerequisite } = fromExpo("@expo/cli/build/src/start/doctor/apple/SimulatorAppPrerequisite");
  const { AppleDeviceManager } = fromExpo("@expo/cli/build/src/start/platforms/ios/AppleDeviceManager");
  SimulatorAppPrerequisite.instance.assertAsync = async () => {
    execFileSync("xcrun", ["simctl", "help"], { stdio: "ignore" });
  };
  AppleDeviceManager.prototype.activateWindowAsync = async function () {
    try {
      await execFileAsync("open", ["-a", hub, `devices://device/open?id=${this.identifier}`]);
    } catch (error) {
      console.warn(`Could not bring Device Hub to the foreground. Open it manually if needed. ${error.message}`);
    }
  };
}

supportDeviceHub();
// Expo gives the simulator a 127.0.0.1 URL even when localhost resolves to ::1 first.
require("node:dns").setDefaultResultOrder("ipv4first");
if (process.argv[2] === "ios") process.argv[2] = "--ios";
const networkFlags = ["--lan", "--tunnel", "--offline", "--localhost", "--host", "-m"];
// Expo accepts --host=value but only the space-separated form of -m.
const args = process.argv.slice(2).map(arg => arg.replace(/^-m=/, "--host="));
if (!args.some(arg => networkFlags.includes(arg.split("=")[0]))) args.unshift("--localhost");
process.argv.splice(2, process.argv.length - 2, "start", ...args);
require(cli);
