import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildPaginatedResponse,
  type PaginatedResponse,
} from '../common/api/paginated-response.util.js';
import { generateUniqueSlug } from '../common/utils/slug.util.js';
import type { CreateBrandDto } from './dto/brand.dtos.js';
import type { ListBrandsQueryDto } from './dto/brand.dtos.js';
import type { UpdateBrandDto } from './dto/brand.dtos.js';

const BRAND_SELECT = {
  id: true,
  name: true,
  slug: true,
  description: true,
  logoUrl: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.BrandSelect;

export type BrandRow = Prisma.BrandGetPayload<{ select: typeof BRAND_SELECT }>;

const BRAND_WITH_COUNT_SELECT = {
  ...BRAND_SELECT,
  _count: { select: { products: true } },
} satisfies Prisma.BrandSelect;

export type BrandWithCountRow = Prisma.BrandGetPayload<{ select: typeof BRAND_WITH_COUNT_SELECT }>;

/**
 * Brand management: unique names/slugs, activation control, and safe
 * deletion (refused while products are attached — deactivate instead).
 */
@Injectable()
export class BrandsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateBrandDto): Promise<BrandRow> {
    const slug = await this.ensureSlug(dto.slug ?? dto.name);
    return this.prisma.brand.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description ?? null,
        logoUrl: dto.logoUrl ?? null,
        isActive: dto.isActive ?? true,
      },
      select: BRAND_SELECT,
    });
  }

  async update(id: string, dto: UpdateBrandDto): Promise<BrandRow> {
    const existing = await this.requireBrand(id);

    let slug = existing.slug;
    if (dto.slug && dto.slug !== existing.slug) {
      slug = await this.ensureSlug(dto.slug, id);
    }

    return this.prisma.brand.update({
      where: { id },
      data: {
        name: dto.name,
        slug,
        description: dto.description,
        logoUrl: dto.logoUrl,
      },
      select: BRAND_SELECT,
    });
  }

  async updateStatus(id: string, isActive: boolean): Promise<BrandRow> {
    await this.requireBrand(id);
    return this.prisma.brand.update({
      where: { id },
      data: { isActive },
      select: BRAND_SELECT,
    });
  }

  /** Refused while any product references the brand (DB Restrict backstop). */
  async delete(id: string): Promise<void> {
    const brand = await this.prisma.brand.findUnique({
      where: { id },
      select: BRAND_WITH_COUNT_SELECT,
    });
    if (!brand) throw new NotFoundException('Brand not found');

    if (brand._count.products > 0) {
      throw new ConflictException(
        'Cannot delete a brand that is assigned to products — deactivate it instead',
      );
    }

    await this.prisma.brand.delete({ where: { id } });
  }

  async listAdmin(query: ListBrandsQueryDto): Promise<PaginatedResponse<BrandWithCountRow>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.BrandWhereInput = {
      ...(query.status ? { isActive: query.status === 'active' } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const orderBy: Prisma.BrandOrderByWithRelationInput = {
      [query.sortBy ?? 'name']: query.sortOrder ?? 'asc',
    };
    const skip = (page - 1) * limit;

    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.brand.findMany({
        where,
        select: BRAND_WITH_COUNT_SELECT,
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.brand.count({ where }),
    ]);

    return buildPaginatedResponse(rows, page, limit, totalItems);
  }

  async getAdmin(id: string): Promise<BrandWithCountRow> {
    const brand = await this.prisma.brand.findUnique({
      where: { id },
      select: BRAND_WITH_COUNT_SELECT,
    });
    if (!brand) throw new NotFoundException('Brand not found');
    return brand;
  }

  async listPublic(query: ListBrandsQueryDto): Promise<PaginatedResponse<BrandRow>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.BrandWhereInput = {
      isActive: true,
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const orderBy: Prisma.BrandOrderByWithRelationInput = {
      [query.sortBy ?? 'name']: query.sortOrder ?? 'asc',
    };

    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.brand.findMany({
        where,
        select: BRAND_SELECT,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.brand.count({ where }),
    ]);

    return buildPaginatedResponse(rows, page, limit, totalItems);
  }

  async getPublicBySlug(slug: string): Promise<BrandRow> {
    const brand = await this.prisma.brand.findUnique({ where: { slug }, select: BRAND_SELECT });
    if (!brand || !brand.isActive) throw new NotFoundException('Brand not found');
    return brand;
  }

  private async ensureSlug(base: string, excludeBrandId?: string): Promise<string> {
    return generateUniqueSlug(base, async (candidate) => {
      const taken = await this.prisma.brand.findFirst({
        where: { slug: candidate, ...(excludeBrandId ? { id: { not: excludeBrandId } } : {}) },
        select: { id: true },
      });
      return taken !== null;
    });
  }

  private async requireBrand(id: string): Promise<BrandRow> {
    const brand = await this.prisma.brand.findUnique({ where: { id }, select: BRAND_SELECT });
    if (!brand) throw new NotFoundException('Brand not found');
    return brand;
  }
}
