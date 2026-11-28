import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { requireBuilding } from '../common/building-scope';
import { AnnouncementsService } from './announcements.service';

class CreateAnnouncementDto {
  @IsString()
  @IsNotEmpty({ message: 'Escribí un título' })
  @MaxLength(120)
  title: string;

  @IsString()
  @IsNotEmpty({ message: 'Escribí el comunicado' })
  @MaxLength(5000)
  body: string;

  @IsOptional()
  @IsBoolean()
  sendEmail?: boolean;
}

@Controller()
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Roles(Role.BUILDING_ADMIN)
  @Get('admin/announcements')
  adminList(@CurrentUser() user: AuthUser) {
    return this.announcements.list(requireBuilding(user));
  }

  @Roles(Role.BUILDING_ADMIN)
  @Post('admin/announcements')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAnnouncementDto) {
    return this.announcements.create(requireBuilding(user), user.id, dto.title, dto.body, dto.sendEmail ?? false);
  }

  @Roles(Role.BUILDING_ADMIN)
  @Delete('admin/announcements/:id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.announcements.remove(requireBuilding(user), id);
  }

  /** Comunicados del edificio del residente. */
  @Roles(Role.RESIDENT)
  @Get('announcements')
  residentList(@CurrentUser() user: AuthUser) {
    return this.announcements.list(requireBuilding(user), 20);
  }
}
