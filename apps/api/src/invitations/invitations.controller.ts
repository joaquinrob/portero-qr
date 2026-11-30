import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Public } from '../auth/decorators';
import { CaptchaDto } from '../auth/dto';
import { RecaptchaGuard } from '../auth/recaptcha.guard';
import { InvitationsService } from './invitations.service';

class AcceptInvitationDto extends CaptchaDto {
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(72, { message: 'La contraseña no puede superar los 72 caracteres' })
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;
}

@Public()
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get(':token')
  preview(@Param('token') token: string) {
    return this.invitations.preview(token);
  }

  // Aceptar la invitación es el registro de la cuenta: lleva captcha.
  @UseGuards(RecaptchaGuard)
  @Post(':token/accept')
  accept(@Param('token') token: string, @Body() dto: AcceptInvitationDto) {
    return this.invitations.accept(token, dto.password, dto.name);
  }
}
