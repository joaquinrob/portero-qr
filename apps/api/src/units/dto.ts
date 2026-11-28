import { MemberRole } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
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
