import { Controller, Get, HttpCode, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import { Public } from '../common/decorators/public.decorator.js';
import { HealthResponseDto } from './dto/health.response.dto.js';
import { HealthService } from './health.service.js';

/**
 * `GET /{API_PREFIX}/health` — reports application status and database
 * connectivity. Returns 200 when healthy, 503 when the application or the
 * database is unhealthy. Exempt from rate limiting and JWT authentication
 * for monitors/load balancers.
 */
@ApiTags('Health')
@SkipThrottle()
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Health check',
    description: 'Reports application status and PostgreSQL connectivity.',
  })
  @ApiOkResponse({ description: 'Application and database are healthy.', type: HealthResponseDto })
  @ApiServiceUnavailableResponse({
    description:
      'Application or database is unhealthy. Standard error envelope; `details` reports the failing components.',
    type: ApiErrorResponseDto,
  })
  async check(): Promise<HealthResponseDto> {
    const result = await this.healthService.check();

    if (result.status === 'error') {
      throw new ServiceUnavailableException({
        message: 'The application is unhealthy: database connectivity check failed.',
        details: result.details,
      });
    }

    return result;
  }
}
