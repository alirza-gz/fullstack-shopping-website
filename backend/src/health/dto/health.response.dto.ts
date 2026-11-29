import { ApiProperty } from '@nestjs/swagger';

export class HealthStatusDetailsDto {
  @ApiProperty({ example: 'up', enum: ['up', 'down'] })
  app!: 'up' | 'down';

  @ApiProperty({ example: 'up', enum: ['up', 'down'] })
  database!: 'up' | 'down';
}

export class HealthResponseDto {
  @ApiProperty({ example: 'ok', enum: ['ok', 'error'] })
  status!: 'ok' | 'error';

  @ApiProperty({ type: HealthStatusDetailsDto })
  details!: HealthStatusDetailsDto;

  @ApiProperty({ example: 42.5, description: 'Process uptime in seconds.' })
  uptimeSeconds!: number;

  @ApiProperty({ example: '2026-01-01T12:00:00.000Z' })
  timestamp!: string;

  @ApiProperty({ example: '0.1.0' })
  version!: string;
}
