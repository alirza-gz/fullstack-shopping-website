import { buildPaginatedResponse } from './paginated-response.util.js';

describe('buildPaginatedResponse', () => {
  it('computes pagination metadata for a middle page', () => {
    const result = buildPaginatedResponse(['c', 'd'], 2, 2, 5);

    expect(result.items).toEqual(['c', 'd']);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 2,
      totalItems: 5,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });
  });

  it('reports no next page on the last page', () => {
    const result = buildPaginatedResponse(['e'], 3, 2, 5);

    expect(result.pagination.hasNextPage).toBe(false);
    expect(result.pagination.hasPreviousPage).toBe(true);
  });

  it('handles empty result sets', () => {
    const result = buildPaginatedResponse([], 1, 20, 0);

    expect(result.items).toEqual([]);
    expect(result.pagination).toEqual({
      page: 1,
      limit: 20,
      totalItems: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });
});
