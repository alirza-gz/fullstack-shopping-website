import { ConsoleLogger, type ConsoleLoggerOptions } from '@nestjs/common';
import type { AppConfig } from '../../config/configuration.js';
import { LOG_LEVELS, LogFormat, NodeEnv, type LogLevel } from '../../config/env.validation.js';

/**
 * Levels shown for each configured minimum severity. `LOG_LEVEL` selects
 * the threshold; all more severe levels are always included.
 */
const LEVEL_THRESHOLDS: Record<LogLevel, LogLevel[]> = {
  error: ['error'],
  warn: ['error', 'warn'],
  log: ['error', 'warn', 'log'],
  debug: ['error', 'warn', 'log', 'debug'],
  verbose: [...LOG_LEVELS],
};

/**
 * Application logger.
 *
 * - Respects `LOG_LEVEL` (error/warn/log/debug/verbose) with sensible
 *   per-environment defaults (`log` in production, `debug` elsewhere).
 * - Emits JSON in production (`LOG_FORMAT=json`) for structured ingestion,
 *   and readable, colored output during development.
 * - Timestamps every entry and tags it with a context (class name or `HTTP`).
 *
 * Sensitive values (passwords, tokens, database URLs) must be redacted by
 * callers before being logged — see `common/utils/redact.util.ts`.
 */
export class AppLogger extends ConsoleLogger {
  constructor(config: AppConfig) {
    const options: ConsoleLoggerOptions = {
      logLevels: LEVEL_THRESHOLDS[config.logLevel],
      timestamp: true,
      colors: config.nodeEnv !== NodeEnv.Production,
      // Structured JSON output for log ingestion in production.
      json: config.logFormat === LogFormat.Json,
    };

    super(options);
  }
}
