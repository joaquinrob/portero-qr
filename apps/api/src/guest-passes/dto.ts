import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ExportFormat } from '../common/export';
import { ListQuery } from '../common/pagination';
import { PASS_STATUSES, PassStatus } from './pass-status';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const PASS_SORT_FIELDS = ['createdAt', 'validFrom', 'validTo', 'guestName', 'code'] as const;

export class ListGuestPassesQuery extends ListQuery {
  @IsOptional()
  @IsIn(PASS_SORT_FIELDS, { message: `Se puede ordenar por: ${PASS_SORT_FIELDS.join(', ')}` })
  sortBy: (typeof PASS_SORT_FIELDS)[number] = 'validFrom';

  @IsOptional()
  @IsIn(PASS_STATUSES, { message: 'Estado inválido' })
  status?: PassStatus;

  @IsOptional()
  @IsString()
  unitId?: string;
}

export class ExportGuestPassesQuery extends ListGuestPassesQuery {
  @IsIn(['xlsx', 'pdf', 'csv'], { message: 'El formato tiene que ser xlsx, pdf o csv' })
  format: ExportFormat = 'xlsx';
}

export class CreateGuestPassDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Ingresá el nombre del invitado' })
  @MaxLength(80)
  guestName: string;

  @IsDateString({}, { message: 'Fecha de inicio inválida' })
  validFrom: string;

  @IsDateString({}, { message: 'Fecha de fin inválida' })
  validTo: string;

  /** Solo si el residente vive en más de una unidad. */
  @IsOptional()
  @IsString()
  unitId?: string;
}

export class UpdateGuestPassDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Ingresá el nombre del invitado' })
  @MaxLength(80)
  guestName?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Fecha de inicio inválida' })
  validFrom?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Fecha de fin inválida' })
  validTo?: string;
}
