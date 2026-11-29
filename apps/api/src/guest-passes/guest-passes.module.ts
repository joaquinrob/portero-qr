import { Module } from '@nestjs/common';
import { GuestPassesController, PublicGuestPassesController } from './guest-passes.controller';
import { GuestPassesService } from './guest-passes.service';

/** Invitados. */
@Module({
  controllers: [GuestPassesController, PublicGuestPassesController],
  providers: [GuestPassesService],
})
export class GuestPassesModule {}
