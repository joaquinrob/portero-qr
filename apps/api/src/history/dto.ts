import { CallType, VisitStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsIn, IsOptional, IsString } from 'class-validator';
import { ExportFormat } from '../common/export';
import { ListQuery } from '../common/pagination';

export const VISIT_SORT_FIELDS = ['startedAt', 'status', 'type', 'distanceMeters'] as const;

export class ListVisitsQuery extends ListQuery {
  @IsOptional()
  @IsIn(VISIT_SORT_FIELDS, { message: `Se puede ordenar por: ${VISIT_SORT_FIELDS.join(', ')}` })
  sortBy: (typeof VISIT_SORT_FIELDS)[number] = 'startedAt';

  @IsOptional()
  @IsEnum(VisitStatus, { message: 'Estado inválido' })
  status?: VisitStatus;

  @IsOptional()
  @IsEnum(CallType, { message: 'Tipo de llamada inválido' })
  type?: CallType;

  /** Desde (incluido) y hasta (excluido), en ISO 8601. */
  @IsOptional()
  @IsDateString({}, { message: 'Fecha "desde" inválida' })
  from?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Fecha "hasta" inválida' })
  to?: string;

  @IsOptional()
  @IsString()
  unitId?: string;

  /** Solo administración: todas las visitas de un dispositivo. */
  @IsOptional()
  @IsString()
  deviceId?: string;
}

export class ExportVisitsQuery extends ListVisitsQuery {
  @IsIn(['xlsx', 'pdf', 'csv'], { message: 'El formato tiene que ser xlsx, pdf o csv' })
  format: ExportFormat = 'xlsx';
}

export class ListMessagesQuery extends ListQuery {
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  unread?: boolean;

  @IsOptional()
  @IsString()
  unitId?: string;
}
