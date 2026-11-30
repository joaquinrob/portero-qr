import { MemberRole } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ExportFormat } from '../common/export';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const clean = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateUnitDto {
  @Transform(clean)
  @IsString()
  @IsNotEmpty({ message: 'Indicá el piso' })
  @MaxLength(10)
  floor: string;

  @Transform(clean)
  @IsString()
  @IsNotEmpty({ message: 'Indicá el departamento' })
  @MaxLength(10)
  number: string;
}

export class UpdateUnitDto {
  @IsOptional()
  @Transform(clean)
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  floor?: string;

  @IsOptional()
  @Transform(clean)
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  number?: string;
}

/** Carga rápida: pisos × departamentos (ej. PB,1,2,3 × A,B = 8 unidades). */
export class BulkUnitsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @IsString({ each: true })
  floors: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsString({ each: true })
  numbers: string[];
}

export class InviteResidentDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Ingresá un correo válido' })
  email: string;

  @IsString()
  @IsNotEmpty({ message: 'Ingresá el nombre' })
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsEnum(MemberRole)
  memberRole?: MemberRole;
}

/** `?q=texto&page=1&limit=10` (mismo formato de paginado que el resto de los listados). */
export class UnitsQuery {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100, { message: 'Se pueden pedir hasta 100 unidades por página' })
  limit = 10;
}

/** `GET /admin/units/export?format=xlsx|pdf|csv&q=` exporta todas las unidades que coinciden con la búsqueda. */
export class ExportUnitsQuery {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsIn(['xlsx', 'pdf', 'csv'], { message: 'El formato tiene que ser xlsx, pdf o csv' })
  format: ExportFormat = 'xlsx';
}
