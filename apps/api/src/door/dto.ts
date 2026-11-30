import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ExportFormat } from '../common/export';
import { ListQuery } from '../common/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** "" o null → null, para poder borrar un campo opcional con PATCH. */
const trimOrNull = ({ value }: { value: unknown }) =>
  value === null ? null : typeof value === 'string' ? value.trim() || null : value;
/** Query string: "true" / "false" → boolean. */
const toBool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export const DOOR_SORT_FIELDS = ['name', 'createdAt', 'openSeconds', 'lastSeenAt'] as const;
export type DoorSortField = (typeof DOOR_SORT_FIELDS)[number];

export class ListDoorsQuery extends ListQuery {
  @IsOptional()
  @IsIn(DOOR_SORT_FIELDS, { message: `Se puede ordenar por: ${DOOR_SORT_FIELDS.join(', ')}` })
  sortBy: DoorSortField = 'name';

  /** Por defecto las puertas van por nombre de la A a la Z. */
  override order: 'asc' | 'desc' = 'asc';

  @IsOptional()
  @Transform(toBool)
  @IsBoolean({ message: 'active tiene que ser true o false' })
  active?: boolean;
}

export class ExportDoorsQuery extends ListDoorsQuery {
  @IsIn(['xlsx', 'pdf', 'csv'], { message: 'El formato tiene que ser xlsx, pdf o csv' })
  format: ExportFormat = 'xlsx';
}

export class CreateDoorDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Ingresá el nombre de la puerta' })
  @MaxLength(60, { message: 'El nombre puede tener hasta 60 caracteres' })
  name: string;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(120, { message: 'La ubicación puede tener hasta 120 caracteres' })
  location?: string | null;

  /** Vacío: se arma uno con el nombre (`portero/edificio/{id}/puerta/{nombre}`). */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  mqttTopic?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Los segundos tienen que ser un número entero' })
  @Min(1, { message: 'La puerta tiene que quedar liberada al menos 1 segundo' })
  @Max(60, { message: 'La puerta puede quedar liberada hasta 60 segundos' })
  openSeconds?: number;

  @IsOptional()
  @IsBoolean()
  isMain?: boolean;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateDoorDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Ingresá el nombre de la puerta' })
  @MaxLength(60, { message: 'El nombre puede tener hasta 60 caracteres' })
  name?: string;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(120, { message: 'La ubicación puede tener hasta 120 caracteres' })
  location?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  mqttTopic?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Los segundos tienen que ser un número entero' })
  @Min(1, { message: 'La puerta tiene que quedar liberada al menos 1 segundo' })
  @Max(60, { message: 'La puerta puede quedar liberada hasta 60 segundos' })
  openSeconds?: number;

  /** Solo `true`: para cambiar la principal se marca otra. */
  @IsOptional()
  @IsBoolean()
  isMain?: boolean;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class OpenDoorDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  visitId?: string;

  /** Sin puerta: la principal. */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  doorId?: string;
}
