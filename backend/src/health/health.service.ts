import { Injectable, Logger } from '@nestjs/common';
import { API_VERSION } from '../config/configuration.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { HealthStatusDetailsDto, HealthResponseDto } from './dto/health.response.dto.js';

/**
 * Verifies application and database health.
 *
 * Database errors are swallowed here (logged, reported as `down`) because
 * the endpoint's contract is to *report* unhealthy state via HTTP 503
 * rather than propagate an exception.
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthResponseDto> {
    const details: HealthStatusDetailsDto = { app: 'up', database: 'down' };

    try {
      await this.prisma.ping();
      details.database = 'up';
    } catch (error) {
      this.logger.warn(
        `Database connectivity check failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return {
      status: details.database === 'up' ? 'ok' : 'error',
      details,
      uptimeSeconds: Number(process.uptime().toFixed(1)),
      timestamp: new Date().toISOString(),
      version: API_VERSION,
    };
  }
}
