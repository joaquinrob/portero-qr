import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Lista paginada (CONTRATO.md §4). */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * Query común de los listados: `?page=1&limit=10&sortBy=createdAt&order=desc&q=texto`.
 * Cada listado extiende esta clase y restringe `sortBy` a sus columnas.
 */
export class ListQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100, { message: 'Se pueden pedir hasta 100 registros por página' })
  limit = 10;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.toLowerCase() : value))
  @IsIn(['asc', 'desc'], { message: 'El orden tiene que ser asc o desc' })
  order: 'asc' | 'desc' = 'desc';

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  q?: string;
}

export function pageArgs(query: ListQuery) {
  return { skip: (query.page - 1) * query.limit, take: query.limit };
}

export function paginated<T>(items: T[], total: number, query: ListQuery): Paginated<T> {
  return { items, total, page: query.page, pageSize: query.limit };
}
