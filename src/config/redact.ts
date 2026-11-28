// Redaction and safe logging (ADR-0003 point 8). Nothing sensitive may reach stderr, tool
// results or test output. stdout carries MCP messages only, so logs always go to stderr.

export const REDACTED = "[REDACTED]";

/** Every form in which a secret can show up in text: plain, URL-encoded, form-encoded. */
function variants(secret: string): string[] {
  const forms = new Set<string>([secret, encodeURIComponent(secret)]);
  forms.add(new URLSearchParams({ k: secret }).toString().slice(2));
  return [...forms];
}

/**
 * Builds a function that masks each known secret in `text`. Longer values are masked first so
 * a secret that contains another one is not left half visible.
 */
export function createRedactor(secrets: Iterable<string>): (text: string) => string {
  const needles = new Set<string>();
  for (const secret of secrets) {
    if (secret === "") continue;
    for (const form of variants(secret)) needles.add(form);
  }
  const ordered = [...needles].sort((a, b) => b.length - a.length);
  return (text) => ordered.reduce((out, needle) => out.split(needle).join(REDACTED), text);
}

/**
 * Removes the query string (and fragment) from every http(s) URL in `text`. The API key travels
 * in the request URL (`?key=`), and errors from HTTP clients often quote the whole URL.
 */
export function stripUrlQueries(text: string): string {
  return text.replace(/(https?:\/\/[^\s?#"'<>`]+)[?#][^\s"'<>`]*/gi, "$1");
}

/** Query strings removed first, then known secrets masked. */
export function sanitizeForLog(text: string, redact: (text: string) => string): string {
  return redact(stripUrlQueries(text));
}

export type LogLevel = "info" | "warn" | "error";

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface LoggerOptions {
  redact: (text: string) => string;
  /** Defaults to stderr. Never stdout. */
  write?: (line: string) => void;
}

export function createLogger(options: LoggerOptions): Logger {
  const write = options.write ?? ((line: string) => void process.stderr.write(line));
  const log = (level: LogLevel, message: string): void => {
    write(`[${level}] ${sanitizeForLog(message, options.redact)}\n`);
  };
  return {
    info: (message) => log("info", message),
    warn: (message) => log("warn", message),
    error: (message) => log("error", message),
  };
}
