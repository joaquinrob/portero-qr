import { BadRequestException, Body, Controller, HttpException, HttpStatus, NotFoundException, Post } from '@nestjs/common';
import { MessageKind, MessageSender } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { AllowVisitor, AuthVisitor, CurrentVisitor } from '../auth/decorators';
import { unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';
import { CallsGateway } from './calls.gateway';

const MAX_TEXT = 500;
/** Sin visita asociada: como mucho estos mensajes por unidad en la ventana de tiempo. */
const LOOSE_LIMIT = 3;
const LOOSE_WINDOW_MS = 10 * 60 * 1000;

class LeaveMessageDto {
  @IsString()
  @IsNotEmpty()
  unitId!: string;

  @IsOptional()
  @IsString()
  visitId?: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'El mensaje está vacío' })
  @MaxLength(MAX_TEXT, { message: `El mensaje puede tener hasta ${MAX_TEXT} caracteres` })
  text!: string;
}

/**
 * Mensaje dejado por el visitante cuando no lo atienden (CONTRATO.md §6, Módulo 02).
 * Lo implementa el Módulo 03 porque dispara `message:left` y la notificación push.
 */
@Controller('public/messages')
export class LeftMessagesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calls: CallsGateway,
  ) {}

  @Post()
  @AllowVisitor()
  async leave(@CurrentVisitor() visitor: AuthVisitor | undefined, @Body() dto: LeaveMessageDto) {
    if (!visitor) throw new BadRequestException('Solo el visitante puede dejar mensajes');

    const unit = await this.prisma.unit.findFirst({
      where: { id: dto.unitId, buildingId: visitor.buildingId },
      select: { id: true, floor: true, number: true },
    });
    if (!unit) throw new NotFoundException('La unidad no existe en este edificio');

    if (dto.visitId) {
      const visit = await this.prisma.visit.findFirst({
        where: { id: dto.visitId, unitId: unit.id, deviceId: visitor.deviceId },
        select: { id: true, messages: { where: { kind: MessageKind.LEFT_MESSAGE }, select: { id: true } } },
      });
      if (!visit) throw new NotFoundException('No se encontró la llamada');
      if (this.calls.isLive(visit.id)) throw new BadRequestException('La llamada todavía está en curso');
      if (visit.messages.length) throw new BadRequestException('Ya dejaste un mensaje para esta llamada');
    } else {
      const recent = await this.prisma.message.count({
        where: {
          unitId: unit.id,
          kind: MessageKind.LEFT_MESSAGE,
          visitId: null,
          createdAt: { gte: new Date(Date.now() - LOOSE_WINDOW_MS) },
        },
      });
      if (recent >= LOOSE_LIMIT) {
        throw new HttpException('Se dejaron muchos mensajes para esta unidad, probá más tarde', HttpStatus.TOO_MANY_REQUESTS);
      }
    }

    const message = await this.prisma.message.create({
      data: {
        unitId: unit.id,
        visitId: dto.visitId ?? null,
        kind: MessageKind.LEFT_MESSAGE,
        sender: MessageSender.VISITOR,
        text: dto.text,
      },
    });
    this.calls.notifyLeftMessage(message, unitLabel(unit));
    return message;
  }
}
