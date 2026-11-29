import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { redactDatabaseUrl } from '../common/utils/redact.util.js';

/**
 * Prisma client exposed as a Nest provider.
 *
 * - Connects through the `pg` driver adapter (Prisma 7 query-compiler client).
 * - Opens the connection on module init and closes it on module destroy /
 *   application shutdown, so the lifecycle is fully managed by the DI
 *   container (`app.enableShutdownHooks()` is enabled in `main.ts`).
 * - Fails fast with a clear, credential-free error when the database is
 *   unreachable at startup.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(configService: AppConfigService) {
    super({
      adapter: new PrismaPg({
        connectionString: configService.config.databaseUrl,
      }),
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
    } catch (error) {
      const reason = error instanceof Error ? redactDatabaseUrl(error.message) : String(error);
      throw new Error(
        `Failed to connect to the database. Verify DATABASE_URL and that PostgreSQL is running. Reason: ${reason}`,
        { cause: error },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Lightweight connectivity probe used by the health-check endpoint.
   * Throws when the database cannot be reached.
   */
  async ping(): Promise<void> {
    await this.$queryRaw`SELECT 1`;
  }
}
