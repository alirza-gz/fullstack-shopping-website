import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppConfigService } from './app-config.service.js';
import { configuration } from './configuration.js';
import { validateEnv } from './env.validation.js';

/**
 * Central configuration module.
 *
 * - Loads `.env` files and validates all environment variables at startup
 *   (fail-fast with clear error messages).
 * - Registers the typed `AppConfig` factory.
 * - Exports `AppConfigService` globally so every module can inject it.
 */
@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env'],
      validate: validateEnv,
      load: [configuration],
    }),
  ],
  providers: [AppConfigService],
  exports: [AppConfigService],
})
export class AppConfigModule {}
