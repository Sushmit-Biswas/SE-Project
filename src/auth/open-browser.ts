// Opens the authorization URL in the user's browser. The URL is passed as one argument and
// never through a shell. Not unit tested: it needs a desktop session.
import { spawn } from "node:child_process";
import { AuthError } from "./types.js";

export async function openInBrowser(url: string): Promise<void> {
  const [command, args] = launcher(url);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  }).catch(() => {
    // The URL is not printed (ADR-0002 point 6), so the message cannot include it.
    throw new AuthError("SIGN_IN_FAILED", "Could not open a browser on this computer.");
  });
}

function launcher(url: string): [string, string[]] {
  if (process.platform === "darwin") return ["open", [url]];
  if (process.platform === "win32") return ["rundll32", ["url.dll,FileProtocolHandler", url]];
  return ["xdg-open", [url]];
}
