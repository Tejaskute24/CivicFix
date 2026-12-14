// src/core/schemas/common.ts
import { z } from 'zod';
import { ComplaintCategory, ComplaintStatus } from '@prisma/client';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const categorySchema = z.nativeEnum(ComplaintCategory);
export const statusSchema = z.nativeEnum(ComplaintStatus);
export const idParamSchema = z.object({ id: z.string().cuid() });
