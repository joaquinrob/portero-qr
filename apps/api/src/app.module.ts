import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AnnouncementsModule } from './announcements/announcements.module';
import { AuthModule } from './auth/auth.module';
import { BuildingsModule } from './buildings/buildings.module';
import { CallsModule } from './calls/calls.module';
import { HealthController } from './health.controller';
import { InvitationsModule } from './invitations/invitations.module';
import { MailModule } from './mail/mail.module';
import { PlatformModule } from './platform/platform.module';
import { PrismaModule } from './prisma/prisma.module';
import { PushModule } from './push/push.module';
import { UnitsModule } from './units/units.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    MailModule,
    AuthModule,
    InvitationsModule,
    BuildingsModule,
    UnitsModule,
    AnnouncementsModule,
    PlatformModule,
    PushModule,
    CallsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
