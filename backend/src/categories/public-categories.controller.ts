import { Controller, Get, Param, NotFoundException } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import { Public } from '../common/decorators/public.decorator.js';
import { PublicCategoryDto } from './dto/category.response.dto.js';
import { CategoriesService } from './categories.service.js';

/** Customer-facing category endpoints — only active categories are exposed. */
@ApiTags('Catalog — Categories')
@Public()
@Controller('categories')
export class PublicCategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'Active category hierarchy (tree)' })
  @ApiOkResponse({ description: 'Active category tree.', type: [PublicCategoryDto] })
  async getTree(): Promise<PublicCategoryDto[]> {
    return this.categoriesService.getPublicTree();
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Active category by slug with its active children' })
  @ApiOkResponse({ description: 'Category with active children.', type: PublicCategoryDto })
  @ApiNotFoundResponse({
    description: 'Category not found or inactive.',
    type: ApiErrorResponseDto,
  })
  async getBySlug(@Param('slug') slug: string): Promise<PublicCategoryDto> {
    const { category, children } = await this.categoriesService.getPublicBySlug(slug);
    if (!category.isActive) throw new NotFoundException('Category not found');

    return {
      id: category.id,
      name: category.name,
      slug: category.slug,
      imageUrl: category.imageUrl,
      children: children.map((child) => ({
        id: child.id,
        name: child.name,
        slug: child.slug,
        imageUrl: child.imageUrl,
        children: [],
      })),
    };
  }
}
