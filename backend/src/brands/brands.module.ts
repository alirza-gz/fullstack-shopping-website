import { Module } from '@nestjs/common';
import { AdminBrandsController } from './admin-brands.controller.js';
import { PublicBrandsController } from './public-brands.controller.js';
import { BrandsService } from './brands.service.js';

@Module({
  controllers: [AdminBrandsController, PublicBrandsController],
  providers: [BrandsService],
  exports: [BrandsService],
})
export class BrandsModule {}
