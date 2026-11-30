import { LockType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateBuildingDto {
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
}

export class UpdateLocationDto {
  @Type(() => Number)
  @IsLatitude({ message: 'Latitud inválida' })
  latitude: number;

  @Type(() => Number)
  @IsLongitude({ message: 'Longitud inválida' })
  longitude: number;

  @Type(() => Number)
  @IsInt()
  @Min(10, { message: 'El radio mínimo es 10 m' })
  @Max(500, { message: 'El radio máximo es 500 m' })
  radiusMeters: number;
}

export class UpdateLockDto {
  @IsEnum(LockType)
  lockType: LockType;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Mínimo 1 segundo' })
  @Max(30, { message: 'Máximo 30 segundos' })
  lockOpenSeconds: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(/^[\w\-/]+$/, { message: 'El tópico solo puede tener letras, números, - _ y /' })
  mqttTopic?: string | null;
}

/** Rango del gráfico de llamadas del inicio: 7, 30 o 90 días. */
export class CallsRangeDto {
  @IsOptional()
  @Type(() => Number)
  @IsIn([7, 30, 90], { message: 'El rango puede ser de 7, 30 o 90 días' })
  days = 30;
}
