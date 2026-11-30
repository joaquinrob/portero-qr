import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** Token del captcha. Lo valida RecaptchaGuard; acá solo se declara para que pase el whitelist. */
export class CaptchaDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  captchaToken?: string;
}

export class LoginDto extends CaptchaDto {
  @Transform(lower)
  @IsEmail({}, { message: 'Ingresá un correo válido' })
  email: string;

  @IsString()
  @IsNotEmpty({ message: 'Ingresá la contraseña' })
  password: string;
}

export class ChangePasswordDto {
  @IsString()
  currentPassword: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña nueva debe tener al menos 8 caracteres' })
  @MaxLength(72, { message: 'La contraseña no puede superar los 72 caracteres' })
  newPassword: string;
}

export class ForgotPasswordDto extends CaptchaDto {
  @Transform(lower)
  @IsEmail({}, { message: 'Ingresá un correo válido' })
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  token: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(72, { message: 'La contraseña no puede superar los 72 caracteres' })
  password: string;
}
