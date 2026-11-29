import { ConflictException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CategoriesService } from './categories.service.js';

type PrismaStub = {
  category: {
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
};

function createService(): { service: CategoriesService; prisma: PrismaStub } {
  const prisma: PrismaStub = {
    category: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() },
  };
  return { service: new CategoriesService(prisma as unknown as PrismaService), prisma };
}

describe('CategoriesService — hierarchy protection', () => {
  it('rejects re-parenting a category under itself', async () => {
    const { service, prisma } = createService();
    prisma.category.findUnique.mockImplementation(({ where }: { where: { id: string } }) => ({
      id: where.id,
      parentId: null,
      slug: 'x',
    }));
    // Walking up from the proposed parent immediately hits the category itself.
    prisma.category.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      where.id === 'parent'
        ? { id: 'parent', parentId: 'self' }
        : where.id === 'self'
          ? { id: 'self', parentId: null }
          : null,
    );

    await expect(service.assertNoCircularReference('self', 'parent')).rejects.toThrow(
      ConflictException,
    );
  });

  it('rejects deep circular chains (grandparent loop)', async () => {
    const { service, prisma } = createService();
    // Chain: parent -> middle -> grandparent -> self
    prisma.category.findUnique.mockImplementation(({ where }: { where: { id: string } }) => {
      const parents: Record<string, string | null> = {
        parent: 'middle',
        middle: 'grandparent',
        grandparent: 'self',
        self: null,
      };
      return parents[where.id] !== undefined ? { id: where.id, parentId: parents[where.id] } : null;
    });

    await expect(service.assertNoCircularReference('self', 'parent')).rejects.toThrow(/circular/i);
  });

  it('allows valid re-parenting', async () => {
    const { service, prisma } = createService();
    prisma.category.findUnique.mockResolvedValue({ id: 'other', parentId: null });

    await expect(service.assertNoCircularReference('self', 'other')).resolves.toBeUndefined();
  });
});

describe('CategoriesService — deletion guards', () => {
  function createDeleteFixture(
    childrenCount: number,
    productCount: number,
  ): {
    service: CategoriesService;
    prisma: PrismaStub;
  } {
    const { service, prisma } = createService();
    prisma.category.findUnique.mockResolvedValue({
      id: 'target',
      slug: 'target',
      children: Array.from({ length: childrenCount }, () => ({ id: `child-${childrenCount}` })),
      _count: { products: productCount },
    });
    return { service, prisma };
  }

  it('refuses deletion while subcategories exist', async () => {
    const { service } = createDeleteFixture(2, 0);

    await expect(service.delete('target')).rejects.toThrow(/subcategories/);
  });

  it('refuses deletion while products are attached', async () => {
    const { service } = createDeleteFixture(0, 3);

    await expect(service.delete('target')).rejects.toThrow(/assigned to products/);
  });

  it('deletes an empty leaf category', async () => {
    const { service, prisma } = createDeleteFixture(0, 0);
    prisma.category.update.mockResolvedValue({});

    await expect(service.delete('target')).resolves.toBeUndefined();
  });
});
