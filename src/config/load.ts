// Configuration loader (ADR-0003). Settings resolve from an environment variable first, then
// `config.json`, then "missing". There are no built-in defaults for any secret.
//
// Rules this file enforces:
// - Test mode never reads the environment variables or `config.json` for these settings.
// - An error never contains a setting value, and never quotes any part of `config.json`.
// - A missing file is fine while the value comes from the environment. A broken file is its
//   own error, and only when the file is actually needed.
import { readFile, stat } from "node:fs/promises";
import type { AppPaths } from "./paths.js";
import { usableValue } from "./value.js";

export type SettingName = "apiKey" | "oauthClientId" | "oauthClientSecret";

interface SettingSpec {
  envVar: string;
  fileKey: SettingName;
  label: string;
}

export const SETTINGS: Readonly<Record<SettingName, SettingSpec>> = {
  apiKey: { envVar: "YOUTUBE_API_KEY", fileKey: "apiKey", label: "API key" },
  oauthClientId: {
    envVar: "YOUTUBE_OAUTH_CLIENT_ID",
    fileKey: "oauthClientId",
    label: "OAuth client ID",
  },
  oauthClientSecret: {
    envVar: "YOUTUBE_OAUTH_CLIENT_SECRET",
    fileKey: "oauthClientSecret",
    label: "OAuth client secret",
  },
};

export const SETTING_NAMES = Object.keys(SETTINGS) as SettingName[];

export type ConfigErrorCode =
  "CONFIG_MISSING" | "CONFIG_FILE_UNREADABLE" | "CONFIG_FILE_INVALID" | "CONFIG_TEST_MODE";

/** Lane A's error model maps these to its "missing configuration" type (ADR-0003). */
export class ConfigError extends Error {
  readonly code: ConfigErrorCode;
  readonly setting: SettingName | undefined;

  constructor(code: ConfigErrorCode, message: string, setting?: SettingName) {
    super(message);
    this.name = "ConfigError";
    this.code = code;
    this.setting = setting;
  }
}

export type SettingSource = "environment" | "file" | "missing";
export type FileState = "absent" | "ok" | "unreadable" | "invalid";

export interface SettingStatus {
  setting: SettingName;
  envVar: string;
  fileKey: string;
  source: SettingSource;
}

/** What `auth status` shows. Never contains a value. */
export interface ConfigDescription {
  testMode: boolean;
  configFile: string;
  file: FileState;
  settings: SettingStatus[];
  warnings: string[];
}

export interface ConfigLoaderOptions {
  paths: AppPaths;
  env?: NodeJS.ProcessEnv;
  /** FR-14. In test mode nothing is read. */
  testMode?: boolean;
}

type FileValues = Partial<Record<SettingName, string>>;

type FileLoad =
  | { state: "absent" }
  | { state: "ok"; values: FileValues }
  | { state: "unreadable" }
  | { state: "invalid"; reason: string };

export class ConfigLoader {
  private readonly paths: AppPaths;
  private readonly env: NodeJS.ProcessEnv;
  private readonly testMode: boolean;
  private file: Promise<FileLoad> | undefined;

  constructor(options: ConfigLoaderOptions) {
    this.paths = options.paths;
    this.env = options.env ?? process.env;
    this.testMode = options.testMode ?? false;
  }

  /** Returns the value, or throws a ConfigError that says how to set it. */
  async get(setting: SettingName): Promise<string> {
    const value = await this.tryGet(setting);
    if (value !== undefined) return value;
    throw this.missing(setting);
  }

  /** Like `get`, but returns undefined when the setting is missing. Broken files still throw. */
  async tryGet(setting: SettingName): Promise<string | undefined> {
    if (this.testMode) return undefined;

    const fromEnv = usableValue(this.env[SETTINGS[setting].envVar]);
    if (fromEnv !== undefined) return fromEnv;

    const file = await this.loadFile();
    if (file.state === "unreadable") {
      throw new ConfigError("CONFIG_FILE_UNREADABLE", "Cannot read config.json.", setting);
    }
    if (file.state === "invalid") {
      throw new ConfigError(
        "CONFIG_FILE_INVALID",
        `config.json is not valid: ${file.reason}`,
        setting,
      );
    }
    if (file.state === "ok") return file.values[setting];
    return undefined;
  }

  /** Values to hand to the redactor. Problems are ignored, because redaction must not fail. */
  async knownSecrets(): Promise<string[]> {
    const secrets: string[] = [];
    for (const name of SETTING_NAMES) {
      try {
        const value = await this.tryGet(name);
        if (value !== undefined) secrets.push(value);
      } catch {
        // A broken file has no readable values to protect.
      }
    }
    return secrets;
  }

  /** Where each setting comes from, never its value (ADR-0003 point 7). */
  async describe(): Promise<ConfigDescription> {
    const base = { testMode: this.testMode, configFile: this.paths.configFile };
    if (this.testMode) {
      return {
        ...base,
        file: "absent",
        settings: SETTING_NAMES.map((setting) => status(setting, "missing")),
        warnings: [],
      };
    }

    const file = await this.loadFile();
    const settings = SETTING_NAMES.map((setting): SettingStatus => {
      if (usableValue(this.env[SETTINGS[setting].envVar]) !== undefined) {
        return status(setting, "environment");
      }
      if (file.state === "ok" && file.values[setting] !== undefined) {
        return status(setting, "file");
      }
      return status(setting, "missing");
    });

    const warnings = file.state === "absent" ? [] : await this.permissionWarnings();
    return { ...base, file: file.state, settings, warnings };
  }

  private missing(setting: SettingName): ConfigError {
    if (this.testMode) {
      return new ConfigError(
        "CONFIG_TEST_MODE",
        "Test mode reads no configuration. Real settings are never used.",
        setting,
      );
    }
    const spec = SETTINGS[setting];
    return new ConfigError(
      "CONFIG_MISSING",
      `No ${spec.label}. Set ${spec.envVar} or \`${spec.fileKey}\` in ${this.paths.configFile}.`,
      setting,
    );
  }

  private loadFile(): Promise<FileLoad> {
    this.file ??= readConfigFile(this.paths.configFile);
    return this.file;
  }

  /** Linux and macOS only: warn if other users can read the folder or the file. */
  private async permissionWarnings(): Promise<string[]> {
    if (process.platform === "win32") return [];
    const warnings: string[] = [];
    for (const [target, label] of [
      [this.paths.configFile, "config.json"],
      [this.paths.folder, "The app folder"],
    ] as const) {
      try {
        const { mode } = await stat(target);
        if ((mode & 0o077) !== 0) {
          warnings.push(`${label} can be read by other users. Run chmod to restrict it.`);
        }
      } catch {
        // Nothing to warn about when it cannot be inspected.
      }
    }
    return warnings;
  }
}

function status(setting: SettingName, source: SettingSource): SettingStatus {
  const spec = SETTINGS[setting];
  return { setting, envVar: spec.envVar, fileKey: spec.fileKey, source };
}

async function readConfigFile(file: string): Promise<FileLoad> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (isErrno(error, "ENOENT")) return { state: "absent" };
    return { state: "unreadable" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // The parser's own message can quote part of the text, so it is not passed on.
    return { state: "invalid", reason: "not valid JSON." };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { state: "invalid", reason: "the top level must be a JSON object." };
  }

  const record = parsed as Record<string, unknown>;
  const values: FileValues = {};
  for (const name of SETTING_NAMES) {
    const raw = record[SETTINGS[name].fileKey];
    if (raw === undefined) continue;
    if (typeof raw !== "string") {
      return { state: "invalid", reason: `\`${SETTINGS[name].fileKey}\` must be a string.` };
    }
    const value = usableValue(raw);
    if (value !== undefined) values[name] = value;
  }
  return { state: "ok", values };
}

function isErrno(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === code;
}
