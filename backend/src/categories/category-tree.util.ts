/** Lightweight category row used to build trees. */
export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  sortOrder: number;
  parentId: string | null;
}

export interface PublicCategoryTreeItem extends CategoryNode {
  children: PublicCategoryTreeItem[];
}

/**
 * Builds the category hierarchy from a flat list in O(n) — one database
 * query feeds the whole tree. Nodes whose parent is missing from the input
 * (e.g. an inactive ancestor) are dropped so deactivated branches disappear
 * from the public tree entirely.
 */
export function buildCategoryTree(nodes: CategoryNode[]): PublicCategoryTreeItem[] {
  const byId = new Map<string, PublicCategoryTreeItem>(
    nodes.map((node) => [node.id, { ...node, children: [] }]),
  );

  const roots: PublicCategoryTreeItem[] = [];
  for (const node of byId.values()) {
    if (node.parentId) {
      const parent = byId.get(node.parentId);
      if (!parent || parent === node) continue; // orphaned/self-parented — drop
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const bySortOrder = (a: PublicCategoryTreeItem, b: PublicCategoryTreeItem): number =>
    a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
  for (const node of byId.values()) node.children.sort(bySortOrder);
  roots.sort(bySortOrder);

  return roots;
}
