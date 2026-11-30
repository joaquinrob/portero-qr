import { Transform, Type } from 'class-transformer';
import { IsLatitude, IsLongitude, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ValidateVisitorDto {
  @IsString()
  @IsNotEmpty({ message: 'Falta el código QR' })
  @MaxLength(200)
  token: string;

  @IsUUID('4', { message: 'Identificador de dispositivo inválido' })
  deviceId: string;

  @Type(() => Number)
  @IsLatitude({ message: 'No se pudo leer tu ubicación' })
  latitude: number;

  @Type(() => Number)
  @IsLongitude({ message: 'No se pudo leer tu ubicación' })
  longitude: number;
}

export class PublicUnitsQuery {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(60)
  q?: string;
}
