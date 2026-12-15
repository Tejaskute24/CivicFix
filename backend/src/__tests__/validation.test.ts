import { describe, it, expect } from 'vitest';
import {
  paginationSchema,
  categorySchema,
  statusSchema,
  idParamSchema,
} from '../core/schemas/common';

describe('Task 7: common query and param validation', () => {
  it('rejects negative page and oversized limit', () => {
    expect(paginationSchema.safeParse({ page: -1, limit: 20 }).success).toBe(false);
    expect(paginationSchema.safeParse({ page: 1, limit: 100000 }).success).toBe(false);
    expect(paginationSchema.safeParse({ page: '2', limit: '50' })).toEqual({
      success: true,
      data: { page: 2, limit: 50 },
    });
  });

  it('rejects invalid category, status, and cuid id', () => {
    expect(categorySchema.safeParse('INVALID_CAT').success).toBe(false);
    expect(statusSchema.safeParse('FOO').success).toBe(false);
    expect(idParamSchema.safeParse({ id: 'not-a-cuid' }).success).toBe(false);
  });
});
