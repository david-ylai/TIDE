export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogEntry {
  level: LogLevel;
  code: string;
  message: string;
  details?: unknown;
  time: string;
}

export class Logger {
  private readonly entries: LogEntry[] = [];

  log(level: LogLevel, code: string, message: string, details?: unknown): void {
    const entry: LogEntry = { level, code, message, details, time: new Date().toISOString() };
    this.entries.push(entry);
    const rendered = `[${entry.level}] ${entry.code}: ${entry.message}`;
    if (level === "error") console.error(rendered, details);
    else if (level === "warn") console.warn(rendered, details);
    else console.info(rendered, details ?? "");
  }

  debug(code: string, message: string, details?: unknown): void {
    this.log("debug", code, message, details);
  }

  info(code: string, message: string, details?: unknown): void {
    this.log("info", code, message, details);
  }

  warn(code: string, message: string, details?: unknown): void {
    this.log("warn", code, message, details);
  }

  error(code: string, message: string, details?: unknown): void {
    this.log("error", code, message, details);
  }

  list(): readonly LogEntry[] {
    return this.entries;
  }
}
