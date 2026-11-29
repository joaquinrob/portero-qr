import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AnnouncementsModule } from './announcements/announcements.module';
import { AuthModule } from './auth/auth.module';
import { BuildingsModule } from './buildings/buildings.module';
import { CallsModule } from './calls/calls.module';
import { GuestPassesModule } from './guest-passes/guest-passes.module';
import { HealthController } from './health.controller';
import { HistoryModule } from './history/history.module';
import { InvitationsModule } from './invitations/invitations.module';
import { MailModule } from './mail/mail.module';
import { MeModule } from './me/me.module';
import { PlatformModule } from './platform/platform.module';
import { PorteroModule } from './portero/portero.module';
import { PrismaModule } from './prisma/prisma.module';
import { PushModule } from './push/push.module';
import { SecurityModule } from './security/security.module';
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
    SecurityModule,
    CallsModule,
    PorteroModule,
    MeModule,
    GuestPassesModule,
    HistoryModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
