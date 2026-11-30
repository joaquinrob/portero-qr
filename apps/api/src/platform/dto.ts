import { Role } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class CreateBuildingDto {
  @IsString()
  @IsNotEmpty({ message: 'Ingresá el nombre del edificio' })
  @MaxLength(80)
  name: string;

  @IsString()
  @IsNotEmpty({ message: 'Ingresá la dirección' })
  @MaxLength(160)
  address: string;

  @Transform(lower)
  @IsEmail({}, { message: 'Ingresá un correo válido para la administración' })
  adminEmail: string;

  @IsString()
  @IsNotEmpty({ message: 'Ingresá el nombre de la administración' })
  @MaxLength(80)
  adminName: string;
}

export class UpdatePlatformBuildingDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  address?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class InviteAdminDto {
  @Transform(lower)
  @IsEmail({}, { message: 'Ingresá un correo válido' })
  email: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;
}

export class ListUsersQuery {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsString()
  buildingId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(100)
  pageSize?: number;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class MetricsQuery {
  @IsOptional()
  @IsDateString({}, { message: 'Fecha "desde" inválida' })
  from?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Fecha "hasta" inválida' })
  to?: string;
}
