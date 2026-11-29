import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminAttributeDto } from './dto/admin-product.response.dto.js';
import type { ReplaceAttributesDto, ReplaceOptionsDto } from './dto/product.dtos.js';

/**
 * Attribute (specifications) and option (variation axes) management. Both use
 * replace-all semantics inside transactions. Replacing options also clears
 * existing variant↔value links (cascades) — reassign variants afterwards.
 */
@Injectable()
export class ProductConfigurationService {
  constructor(private readonly prisma: PrismaService) {}

  async replaceAttributes(
    productId: string,
    dto: ReplaceAttributesDto,
  ): Promise<AdminAttributeDto[]> {
    await this.assertProduct(productId);

    const names = dto.attributes.map((attribute) => attribute.name.toLowerCase());
    if (new Set(names).size !== names.length) {
      throw new BadRequestException('Attribute names must be unique within a product');
    }

    const rows = await this.prisma.$transaction(async (tx) => {
      await tx.productAttribute.deleteMany({ where: { productId } });
      if (dto.attributes.length === 0) return [];
      await tx.productAttribute.createMany({
        data: dto.attributes.map((attribute, index) => ({
          productId,
          name: attribute.name,
          value: attribute.value,
          unit: attribute.unit ?? null,
          sortOrder: attribute.sortOrder ?? index,
        })),
      });
      return tx.productAttribute.findMany({
        where: { productId },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, value: true, unit: true, sortOrder: true },
      });
    });

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      value: row.value,
      unit: row.unit,
      sortOrder: row.sortOrder,
    }));
  }

  async replaceOptions(
    productId: string,
    dto: ReplaceOptionsDto,
  ): Promise<
    {
      id: string;
      name: string;
      sortOrder: number;
      values: { id: string; value: string; sortOrder: number }[];
    }[]
  > {
    await this.assertProduct(productId);

    const optionNames = dto.options.map((option) => option.name.toLowerCase());
    if (new Set(optionNames).size !== optionNames.length) {
      throw new BadRequestException('Option names must be unique within a product');
    }
    for (const option of dto.options) {
      const values = option.values.map((value) => value.value.toLowerCase());
      if (new Set(values).size !== values.length) {
        throw new BadRequestException(`Option "${option.name}" has duplicate values`);
      }
    }

    const rows = await this.prisma.$transaction(async (tx) => {
      // Cascades remove old values AND their variant links.
      await tx.productOption.deleteMany({ where: { productId } });
      for (const option of dto.options) {
        await tx.productOption.create({
          data: {
            productId,
            name: option.name,
            sortOrder: option.sortOrder ?? 0,
            values: {
              create: option.values.map((value, index) => ({
                value: value.value,
                sortOrder: value.sortOrder ?? index,
              })),
            },
          },
          select: { id: true },
        });
      }

      return tx.productOption.findMany({
        where: { productId },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          sortOrder: true,
          values: {
            orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
            select: { id: true, value: true, sortOrder: true },
          },
        },
      });
    });

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      sortOrder: row.sortOrder,
      values: row.values.map((value) => ({
        id: value.id,
        value: value.value,
        sortOrder: value.sortOrder,
      })),
    }));
  }

  private async assertProduct(productId: string): Promise<void> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('Product not found');
  }
}
