import { ReportStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ListQuery } from '../common/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class BlockDeviceDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Indicá el motivo del bloqueo' })
  @MaxLength(200)
  reason: string;

  /** Sin fecha: bloqueo permanente hasta que se levante a mano. */
  @IsOptional()
  @IsDateString({}, { message: 'Fecha de vencimiento inválida' })
  expiresAt?: string;
}

export class UpdateLimitsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'El límite mínimo es 1 llamada por hora' })
  @Max(60, { message: 'El límite máximo es 60 llamadas por hora' })
  callLimitPerHour: number;
}

export class CreateReportDto {
  @IsString()
  @IsNotEmpty({ message: 'Falta la visita' })
  visitId: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Contanos qué pasó' })
  @MaxLength(500)
  reason: string;
}

export class ListReportsQuery extends ListQuery {
  @IsOptional()
  @IsIn(['createdAt', 'status'])
  sortBy: 'createdAt' | 'status' = 'createdAt';

  @IsOptional()
  @IsEnum(ReportStatus)
  status?: ReportStatus;

  @IsOptional()
  @IsString()
  buildingId?: string;
}

export class ListBlocksQuery extends ListQuery {
  @IsOptional()
  @IsIn(['createdAt', 'expiresAt'])
  sortBy: 'createdAt' | 'expiresAt' = 'createdAt';

  @IsOptional()
  @IsString()
  buildingId?: string;
}

export class UpdateReportDto {
  @IsIn([ReportStatus.REVIEWED, ReportStatus.DISMISSED, ReportStatus.OPEN], { message: 'Estado inválido' })
  status: ReportStatus;
}
