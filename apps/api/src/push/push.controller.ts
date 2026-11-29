import { Body, Controller, Delete, Get, HttpCode, Post, ServiceUnavailableException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsString, IsUrl, MaxLength, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, Public, Roles } from '../auth/decorators';
import { PushService } from './push.service';

class PushKeysDto {
  @IsString()
  @MaxLength(200)
  p256dh!: string;

  @IsString()
  @MaxLength(100)
  auth!: string;
}

class SubscribeDto {
  @IsUrl({ protocols: ['https'], require_tld: false })
  @MaxLength(1000)
  endpoint!: string;

  @ValidateNested()
  @Type(() => PushKeysDto)
  keys!: PushKeysDto;
}

class UnsubscribeDto {
  @IsString()
  @MaxLength(1000)
  endpoint!: string;
}

@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Public()
  @Get('vapid-public-key')
  vapidPublicKey() {
    const publicKey = this.push.vapidPublicKey;
    if (!publicKey) throw new ServiceUnavailableException('Las notificaciones no están configuradas en el servidor');
    return { publicKey };
  }

  @Roles(Role.RESIDENT)
  @Post('subscribe')
  async subscribe(@CurrentUser() user: AuthUser, @Body() dto: SubscribeDto) {
    await this.push.subscribe(user.id, { endpoint: dto.endpoint, p256dh: dto.keys.p256dh, auth: dto.keys.auth });
    return { ok: true };
  }

  @Roles(Role.RESIDENT)
  @Delete('subscribe')
  @HttpCode(200)
  async unsubscribe(@CurrentUser() user: AuthUser, @Body() dto: UnsubscribeDto) {
    await this.push.unsubscribe(user.id, dto.endpoint);
    return { ok: true };
  }
}
