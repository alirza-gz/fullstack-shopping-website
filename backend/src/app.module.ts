import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { TransformInterceptor } from './common/interceptors/transform.interceptor.js';
import { AppConfigModule, AppConfigService } from './config/index.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    AppConfigModule,
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        throttlers: [
          {
            ttl: config.config.throttle.ttlMs,
            limit: config.config.throttle.limit,
          },
        ],
      }),
    }),
    PrismaModule,
    HealthModule,
  ],
  providers: [
    // Global request validation: rejects unknown properties and transforms
    // payloads into DTO instances.
    { provide: APP_PIPE, useValue: createValidationPipe() },
    // Global rate limiting (skippable per endpoint via @SkipThrottle).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Wraps successful responses into the standard envelope.
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    // Converts every thrown error into the standard error envelope.
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}

function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    // Strip properties that are not part of the DTO.
    whitelist: true,
    // Reject (400) instead of silently stripping unexpected properties.
    forbidNonWhitelisted: true,
    // Transform payloads to DTO instances (@Type conversions, defaults).
    transform: true,
    transformOptions: { enableImplicitConversion: false },
    validationError: { target: false, value: false },
  });
}
