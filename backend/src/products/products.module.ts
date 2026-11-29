import { Module } from '@nestjs/common';
import { AdminProductsController } from './admin-products.controller.js';
import { PublicProductsController } from './public-products.controller.js';
import { ProductsService } from './products.service.js';
import { ProductVariantsService } from './product-variants.service.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductConfigurationService } from './product-configuration.service.js';
import { PublicCatalogService } from './public-catalog.service.js';

@Module({
  controllers: [AdminProductsController, PublicProductsController],
  providers: [
    ProductsService,
    ProductVariantsService,
    ProductImagesService,
    ProductConfigurationService,
    PublicCatalogService,
  ],
  exports: [ProductsService, PublicCatalogService],
})
export class ProductsModule {}
