import { DisplayMode } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UnitScopeQuery {
  @IsOptional()
  @IsString()
  unitId?: string;
}

export class UpdateMyUnitDto {
  @IsOptional()
  @IsEnum(DisplayMode, { message: 'Forma de aparecer en el listado inválida' })
  displayMode?: DisplayMode;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40, { message: 'El nombre visible puede tener hasta 40 caracteres' })
  displayName?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40, { message: 'El alias puede tener hasta 40 caracteres' })
  alias?: string | null;

  @IsOptional()
  @IsBoolean()
  dndEnabled?: boolean;

  /** "HH:mm" en hora del edificio. Ambos vacíos con `dndEnabled` = todo el día. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @Matches(HHMM, { message: 'La hora de inicio tiene que tener el formato HH:mm' })
  dndStart?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @Matches(HHMM, { message: 'La hora de fin tiene que tener el formato HH:mm' })
  dndEnd?: string | null;
}

export class InviteHousemateDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Ingresá un correo válido' })
  email: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Ingresá el nombre' })
  @MaxLength(80)
  name: string;
}
