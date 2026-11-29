import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_CONFIG_NAMESPACE, type AppConfig } from './configuration.js';
import { LogFormat, NodeEnv } from './env.validation.js';

/**
 * Type-safe, DI-friendly access to the application configuration.
 * Wraps `ConfigService` so consumers never deal with untyped
 * `get('SOME_VAR')` lookups — see the `config` getter.
 */
@Injectable()
export class AppConfigService {
  private readonly appConfig: AppConfig;

  constructor(private readonly configService: ConfigService) {
    const loaded = this.configService.get<AppConfig>(APP_CONFIG_NAMESPACE);

    if (!loaded) {
      throw new Error(
        'Application configuration could not be loaded. Ensure ConfigModule is initialized with the `configuration` factory.',
      );
    }

    this.appConfig = loaded;
  }

  get config(): AppConfig {
    return this.appConfig;
  }

  get isDevelopment(): boolean {
    return this.appConfig.nodeEnv === NodeEnv.Development;
  }

  get isTest(): boolean {
    return this.appConfig.nodeEnv === NodeEnv.Test;
  }

  get isProduction(): boolean {
    return this.appConfig.nodeEnv === NodeEnv.Production;
  }

  get logsAreJson(): boolean {
    return this.appConfig.logFormat === LogFormat.Json;
  }
}
