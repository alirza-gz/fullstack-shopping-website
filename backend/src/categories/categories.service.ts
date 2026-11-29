import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { generateUniqueSlug } from '../common/utils/slug.util.js';
import {
  buildPaginatedResponse,
  type PaginatedResponse,
} from '../common/api/paginated-response.util.js';
import { buildCategoryTree, type PublicCategoryTreeItem } from './category-tree.util.js';
import type { CreateCategoryDto } from './dto/category.dtos.js';
import type { UpdateCategoryDto } from './dto/category.dtos.js';
import type { ListCategoriesQueryDto } from './dto/category.dtos.js';

const CATEGORY_SELECT = {
  id: true,
  name: true,
  slug: true,
  description: true,
  imageUrl: true,
  parentId: true,
  isActive: true,
  sortOrder: true,
  metaTitle: true,
  metaDescription: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CategorySelect;

type CategoryRow = Prisma.CategoryGetPayload<{ select: typeof CATEGORY_SELECT }>;

const CATEGORY_WITH_CHILDREN_SELECT = {
  ...CATEGORY_SELECT,
  children: { select: { id: true } },
  _count: { select: { products: true } },
} satisfies Prisma.CategorySelect;

type CategoryWithChildrenRow = Prisma.CategoryGetPayload<{
  select: typeof CATEGORY_WITH_CHILDREN_SELECT;
}>;

/**
 * Category management. The hierarchy is a self-referencing tree with:
 * - slug uniqueness (auto-generated, collision-safe),
 * - circular-reference prevention on re-parenting,
 * - safe deletion (blocked while children or products are attached).
 */
@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateCategoryDto): Promise<CategoryRow> {
    if (dto.parentId) await this.requireCategory(dto.parentId);

    const slug = await this.ensureSlug(dto.slug ?? dto.name);
    return this.prisma.category.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description ?? null,
        imageUrl: dto.imageUrl ?? null,
        parentId: dto.parentId ?? null,
        isActive: dto.isActive ?? true,
        sortOrder: dto.sortOrder ?? 0,
        metaTitle: dto.metaTitle ?? null,
        metaDescription: dto.metaDescription ?? null,
      },
      select: CATEGORY_SELECT,
    });
  }

  async update(id: string, dto: UpdateCategoryDto): Promise<CategoryRow> {
    const existing = await this.requireCategory(id);

    if (dto.parentId && dto.parentId !== existing.parentId) {
      await this.requireCategory(dto.parentId);
      await this.assertNoCircularReference(id, dto.parentId);
    }

    let slug = existing.slug;
    if (dto.slug && dto.slug !== existing.slug) {
      slug = await this.ensureSlug(dto.slug, id);
    }

    return this.prisma.category.update({
      where: { id },
      data: {
        name: dto.name,
        slug,
        description: dto.description,
        imageUrl: dto.imageUrl,
        parentId: dto.parentId,
        sortOrder: dto.sortOrder,
        metaTitle: dto.metaTitle,
        metaDescription: dto.metaDescription,
      },
      select: CATEGORY_SELECT,
    });
  }

  async updateStatus(id: string, isActive: boolean): Promise<CategoryRow> {
    await this.requireCategory(id);
    return this.prisma.category.update({
      where: { id },
      data: { isActive },
      select: CATEGORY_SELECT,
    });
  }

  /**
   * Deleting is refused while the category has children or attached products —
   * move children or detach products first (no destructive cascade).
   */
  async delete(id: string): Promise<void> {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: { ...CATEGORY_WITH_CHILDREN_SELECT },
    });
    if (!category) throw new NotFoundException('Category not found');

    if (category.children.length > 0) {
      throw new ConflictException(
        'Cannot delete a category that has subcategories — move or delete them first',
      );
    }
    if (category._count.products > 0) {
      throw new ConflictException(
        'Cannot delete a category that is assigned to products — detach it first',
      );
    }

    await this.prisma.category.delete({ where: { id } });
  }

  async listAdmin(query: ListCategoriesQueryDto): Promise<PaginatedResponse<CategoryRow>> {
    const page = 1;
    const limit = 200; // categories are a bounded admin dataset — single page
    const where: Prisma.CategoryWhereInput = {
      ...(query.status ? { isActive: query.status === 'active' } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    };

    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.category.findMany({
        where,
        select: CATEGORY_SELECT,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        skip: 0,
        take: limit,
      }),
      this.prisma.category.count({ where }),
    ]);

    return buildPaginatedResponse(rows, page, limit, totalItems);
  }

  async getAdmin(id: string): Promise<CategoryWithChildrenRow> {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: CATEGORY_WITH_CHILDREN_SELECT,
    });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  /** Active categories as a tree — single query, assembled in memory. */
  async getPublicTree(): Promise<PublicCategoryTreeItem[]> {
    const rows = await this.prisma.category.findMany({
      where: { isActive: true },
      select: { id: true, name: true, slug: true, imageUrl: true, sortOrder: true, parentId: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return buildCategoryTree(rows);
  }

  /** Active category by slug with its active children. */
  async getPublicBySlug(slug: string): Promise<{
    category: CategoryRow;
    children: CategoryRow[];
  }> {
    const category = await this.prisma.category.findUnique({
      where: { slug },
      select: CATEGORY_SELECT,
    });
    if (!category || !category.isActive) throw new NotFoundException('Category not found');

    const children = await this.prisma.category.findMany({
      where: { parentId: category.id, isActive: true },
      select: CATEGORY_SELECT,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return { category, children };
  }

  /** Walks up the ancestor chain from `newParentId`; reaching `categoryId` means a cycle. */
  async assertNoCircularReference(categoryId: string, newParentId: string): Promise<void> {
    let currentId: string | null = newParentId;
    const visited = new Set<string>();

    while (currentId) {
      if (currentId === categoryId) {
        throw new ConflictException(
          'A category cannot be nested inside itself (circular hierarchy)',
        );
      }
      if (visited.has(currentId)) break; // defensive: existing data cycles
      visited.add(currentId);

      const parent: { parentId: string | null } | null = await this.prisma.category.findUnique({
        where: { id: currentId },
        select: { parentId: true },
      });
      currentId = parent?.parentId ?? null;
    }
  }

  private async ensureSlug(base: string, excludeCategoryId?: string): Promise<string> {
    return generateUniqueSlug(base, async (candidate) => {
      const taken = await this.prisma.category.findFirst({
        where: {
          slug: candidate,
          ...(excludeCategoryId ? { id: { not: excludeCategoryId } } : {}),
        },
        select: { id: true },
      });
      return taken !== null;
    });
  }

  private async requireCategory(id: string): Promise<CategoryRow> {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: CATEGORY_SELECT,
    });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }
}
