import { SetMetadata } from '@nestjs/common';

/** Marks a route (or controller) as publicly accessible, skipping JWT auth. */
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
