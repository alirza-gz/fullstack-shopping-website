import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminImageDto } from './dto/admin-product.response.dto.js';
import type { CreateImageDto, UpdateImageDto } from './dto/product.dtos.js';

const IMAGE_SELECT = {
  id: true,
  productId: true,
  variantId: true,
  imageUrl: true,
  altText: true,
  isPrimary: true,
  sortOrder: true,
} satisfies Prisma.ProductImageSelect;

type ImageRow = Prisma.ProductImageGetPayload<{ select: typeof IMAGE_SELECT }>;

/**
 * Product image management (URLs only in this phase — an upload provider can
 * plug in later). Guarantees at most one primary image per product: primary
 * switches and deletions run in transactions, and deleting the primary
 * promotes the earliest remaining image.
 */
@Injectable()
export class ProductImagesService {
  constructor(private readonly prisma: PrismaService) {}

  async addImage(productId: string, dto: CreateImageDto): Promise<AdminImageDto> {
    await this.assertProduct(productId);
    if (dto.variantId) await this.assertVariant(productId, dto.variantId);

    const row = await this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary === true) {
        await tx.productImage.updateMany({
          where: { productId, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      return tx.productImage.create({
        data: {
          productId,
          variantId: dto.variantId ?? null,
          imageUrl: dto.imageUrl,
          altText: dto.altText ?? null,
          isPrimary: dto.isPrimary === true,
          sortOrder: dto.sortOrder ?? 0,
        },
        select: IMAGE_SELECT,
      });
    });

    return this.toResponse(row);
  }

  async updateImage(
    productId: string,
    imageId: string,
    dto: UpdateImageDto,
  ): Promise<AdminImageDto> {
    await this.assertProduct(productId);
    await this.assertImage(productId, imageId);
    if (dto.variantId) await this.assertVariant(productId, dto.variantId);

    const row = await this.prisma.productImage.update({
      where: { id: imageId },
      data: {
        imageUrl: dto.imageUrl,
        altText: dto.altText,
        variantId: dto.variantId === undefined ? undefined : (dto.variantId ?? null),
        sortOrder: dto.sortOrder,
      },
      select: IMAGE_SELECT,
    });

    return this.toResponse(row);
  }

  async deleteImage(productId: string, imageId: string): Promise<{ message: string }> {
    await this.assertProduct(productId);
    const image = await this.assertImage(productId, imageId);

    await this.prisma.$transaction(async (tx) => {
      await tx.productImage.delete({ where: { id: imageId } });

      // Primary-image consistency: promote the earliest remaining image.
      if (image.isPrimary) {
        const successor = await tx.productImage.findFirst({
          where: { productId },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
          select: { id: true },
        });
        if (successor) {
          await tx.productImage.update({
            where: { id: successor.id },
            data: { isPrimary: true },
            select: { id: true },
          });
        }
      }
    });

    return { message: 'Image removed' };
  }

  async setPrimary(productId: string, imageId: string): Promise<AdminImageDto> {
    await this.assertProduct(productId);
    await this.assertImage(productId, imageId);

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.productImage.updateMany({
        where: { productId, isPrimary: true },
        data: { isPrimary: false },
      });
      return tx.productImage.update({
        where: { id: imageId },
        data: { isPrimary: true },
        select: IMAGE_SELECT,
      });
    });

    return this.toResponse(row);
  }

  private toResponse(row: ImageRow): AdminImageDto {
    return {
      id: row.id,
      imageUrl: row.imageUrl,
      altText: row.altText,
      variantId: row.variantId,
      isPrimary: row.isPrimary,
      sortOrder: row.sortOrder,
    };
  }

  private async assertProduct(productId: string): Promise<void> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('Product not found');
  }

  private async assertVariant(productId: string, variantId: string): Promise<void> {
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
      select: { id: true },
    });
    if (!variant) throw new NotFoundException('Variant does not belong to this product');
  }

  private async assertImage(productId: string, imageId: string): Promise<ImageRow> {
    const image = await this.prisma.productImage.findFirst({
      where: { id: imageId, productId },
      select: IMAGE_SELECT,
    });
    if (!image) throw new NotFoundException('Image not found');
    return image;
  }
}
