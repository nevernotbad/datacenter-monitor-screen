import { LOG_LEVEL_STORAGE_KEY } from '../config/files';

const LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99,
} as const;

type LogLevel = keyof typeof LEVELS;
type ConsoleMethod = 'log' | 'info' | 'warn' | 'error';

function getStoredLevel(): LogLevel {
  const saved = localStorage.getItem(LOG_LEVEL_STORAGE_KEY);
  return saved && saved in LEVELS ? saved as LogLevel : 'info';
}

export function createLogger(scope: string) {
  const entries: unknown[] = [];

  function write(level: LogLevel, message: string, meta?: unknown) {
    const entry = { at: new Date().toISOString(), level, scope, message, meta: meta ?? null };
    entries.push(entry);
    if (entries.length > 200) entries.shift();
    (window as any).__DC_MONITOR_LOGS__ = entries;
    if (LEVELS[level] < LEVELS[getStoredLevel()]) return;
    const method: ConsoleMethod = level === 'debug' || level === 'silent' ? 'log' : level;
    console[method](`[${scope}] ${message}`, meta ?? '');
  }

  return {
    debug: (message: string, meta?: unknown) => write('debug', message, meta),
    info: (message: string, meta?: unknown) => write('info', message, meta),
    warn: (message: string, meta?: unknown) => write('warn', message, meta),
    error: (message: string, meta?: unknown) => write('error', message, meta),
    entries,
  };
}

export function installGlobalErrorHandlers(logger: ReturnType<typeof createLogger>) {
  window.addEventListener('error', (event) => {
    logger.error('uncaught browser error', {
      message: event.message,
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    logger.error('unhandled promise rejection', { reason: String(event.reason?.message || event.reason) });
  });
}
