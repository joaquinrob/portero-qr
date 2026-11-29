import { Body, Controller, HttpCode, HttpException, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { DoorError, DoorService } from './door.service';

class OpenDoorDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  visitId?: string;
}

@Controller('door')
export class DoorController {
  constructor(private readonly door: DoorService) {}

  /** Botón "Abrir puerta" del residente. Durante una llamada la web usa el evento `door:open` del socket. */
  @Roles(Role.RESIDENT)
  @Post('open')
  @HttpCode(200)
  async open(@CurrentUser() user: AuthUser, @Body() dto: OpenDoorDto) {
    try {
      const { eventId, visitId, seconds, confirmed } = await this.door.open(user.id, dto.visitId);
      return { eventId, visitId, seconds, confirmed };
    } catch (err) {
      if (err instanceof DoorError) throw new HttpException(err.message, err.status);
      throw err;
    }
  }
}
