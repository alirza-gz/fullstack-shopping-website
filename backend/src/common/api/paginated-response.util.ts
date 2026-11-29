/**
 * Reusable pagination metadata for list endpoints.
 */
export interface PageMeta {
  readonly page: number;
  readonly limit: number;
  readonly totalItems: number;
  readonly totalPages: number;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

/**
 * Standard shape returned by paginated list endpoints. Wrapped by the
 * global `TransformInterceptor` into the standard success envelope:
 * `{ success: true, data: { items, pagination }, meta }`.
 */
export interface PaginatedResponse<T> {
  readonly items: T[];
  readonly pagination: PageMeta;
}

/**
 * Builds the standard paginated response from a raw slice of data.
 *
 * @param items       The page of data (already sliced by caller).
 * @param page        1-based page number.
 * @param limit       Page size.
 * @param totalItems  Total number of items matching the query (before slicing).
 */
export function buildPaginatedResponse<T>(
  items: T[],
  page: number,
  limit: number,
  totalItems: number,
): PaginatedResponse<T> {
  const totalPages = limit > 0 ? Math.ceil(totalItems / limit) : 0;

  return {
    items,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1 && totalItems > 0,
    },
  };
}
