type LogLevel = "info" | "warn" | "error" | "debug";

interface LogEntry {
  level: LogLevel;
  message: string;
  context?: Record<string, unknown>;
  timestamp: string;
}

function formatLog(entry: LogEntry): string {
  const { level, message, context, timestamp } = entry;
  const prefix = `[${timestamp}] [${level.toUpperCase().padEnd(5)}]`;
  const ctx = context ? ` ${JSON.stringify(context)}` : "";
  return `${prefix} ${message}${ctx}`;
}

class Logger {
  private namespace: string;

  constructor(namespace: string) {
    this.namespace = namespace;
  }

  private log(level: LogLevel, message: string, context?: Record<string, unknown>) {
    const entry: LogEntry = {
      level,
      message: `[${this.namespace}] ${message}`,
      context,
      timestamp: new Date().toISOString(),
    };

    const formatted = formatLog(entry);

    if (level === "error") {
      console.error(formatted);
    } else if (level === "warn") {
      console.warn(formatted);
    } else {
      console.log(formatted);
    }
  }

  info(message: string, context?: Record<string, unknown>) {
    this.log("info", message, context);
  }

  warn(message: string, context?: Record<string, unknown>) {
    this.log("warn", message, context);
  }

  error(message: string, context?: Record<string, unknown>) {
    this.log("error", message, context);
  }

  debug(message: string, context?: Record<string, unknown>) {
    if (process.env.NODE_ENV === "development") {
      this.log("debug", message, context);
    }
  }
}

export function createLogger(namespace: string): Logger {
  return new Logger(namespace);
}

export const logger = createLogger("pipeline");
