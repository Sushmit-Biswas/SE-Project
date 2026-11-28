import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);

// Conservative ACL audit for the application folder or a quota file.
// SYSTEM and local Administrators are trusted operating-system administrators.
export async function verifyWindowsAcl(file: string): Promise<boolean> {
  if (process.platform !== "win32") return false;
  const command = `
$ErrorActionPreference = 'Stop'
$a = Get-Acl -LiteralPath $env:LANE_B_ACL_PATH
$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
if ($a.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $me) { exit 2 }
$trusted = @($me, 'S-1-5-18', 'S-1-5-32-544')
foreach ($r in $a.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier])) {
  if ($r.AccessControlType -eq 'Allow' -and $trusted -notcontains $r.IdentityReference.Value) { exit 3 }
}
exit 0`;
  try {
    await execute("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], {
      env: { ...process.env, LANE_B_ACL_PATH: file },
      timeout: 10000,
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}
