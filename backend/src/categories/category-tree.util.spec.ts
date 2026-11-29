import { buildCategoryTree, type CategoryNode } from './category-tree.util.js';

function node(overrides: Partial<CategoryNode> & Pick<CategoryNode, 'id'>): CategoryNode {
  return {
    name: overrides.id,
    slug: overrides.id,
    imageUrl: null,
    sortOrder: 0,
    parentId: null,
    ...overrides,
  };
}

describe('buildCategoryTree', () => {
  it('nests children under their parents and sorts by sortOrder then name', () => {
    const tree = buildCategoryTree([
      node({ id: 'b', name: 'Beta', sortOrder: 1 }),
      node({ id: 'a', name: 'Alpha', sortOrder: 1 }),
      node({ id: 'a1', parentId: 'a', sortOrder: 0 }),
      node({ id: 'a2', parentId: 'a', sortOrder: 1 }),
    ]);

    expect(tree.map((root) => root.id)).toEqual(['a', 'b']);
    expect(tree[0].children.map((child) => child.id)).toEqual(['a1', 'a2']);
    expect(tree[0].children[0].children).toEqual([]);
  });

  it('drops orphans whose parent chain is missing', () => {
    const tree = buildCategoryTree([
      node({ id: 'root' }),
      node({ id: 'orphan', parentId: 'missing' }),
    ]);

    expect(tree.map((root) => root.id)).toEqual(['root']);
  });

  it('handles an empty catalog', () => {
    expect(buildCategoryTree([])).toEqual([]);
  });
});
