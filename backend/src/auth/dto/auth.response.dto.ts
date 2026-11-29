import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from '../../users/dto/user.response.dto.js';

/** Successful login response. The refresh token travels in an HttpOnly cookie. */
export class LoginResponseDto {
  @ApiProperty({ description: 'Short-lived JWT access token; send as a Bearer token.' })
  accessToken!: string;

  @ApiProperty({ type: UserResponseDto })
  user!: UserResponseDto;
}

/** Successful refresh response — a fresh access token; the refresh cookie is rotated. */
export class RefreshResponseDto {
  @ApiProperty({ description: 'New short-lived JWT access token.' })
  accessToken!: string;
}

/** Logout confirmation. The refresh cookie is cleared by the server. */
export class LogoutResponseDto {
  @ApiProperty({ example: 'Logged out' })
  message!: string;
}
