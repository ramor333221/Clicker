import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ContactPhoneSchema,
  CreateUserSchema,
  ResetPasswordSchema,
  UserNameSchema,
  type ContactPhone,
  type CreateUser,
  type ResetPassword,
  type UserName,
} from '@klikerim/contracts';
import type { Actor } from '../auth/actor';
import { AdminGuard, HostAuthGuard } from '../auth/auth.guard';
import { CurrentHost } from '../auth/current-host.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { AdminService } from './admin.service';

@Controller('api/admin')
@UseGuards(HostAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('summary')
  summary() {
    return this.admin.summary();
  }

  @Get('users')
  users() {
    return this.admin.users();
  }

  @Post('users')
  createUser(@CurrentHost() host: Actor, @Body(new ZodPipe(CreateUserSchema)) body: CreateUser) {
    return this.admin.createUser(host, body);
  }

  @Post('users/:id/approve')
  @HttpCode(204)
  async approveUser(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.admin.approveUser(host, id);
  }

  @Post('users/:id/block')
  @HttpCode(204)
  async blockUser(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.admin.blockUser(host, id);
  }

  @Post('users/:id/unblock')
  @HttpCode(204)
  async unblockUser(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.admin.unblockUser(host, id);
  }

  @Post('users/:id/password')
  @HttpCode(204)
  async resetPassword(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ResetPasswordSchema)) body: ResetPassword,
  ) {
    await this.admin.resetPassword(host, id, body.password);
  }

  @Put('users/:id/name')
  @HttpCode(204)
  async renameUser(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(UserNameSchema)) body: UserName,
  ) {
    await this.admin.renameUser(host, id, body.name);
  }

  @Delete('users/:id')
  @HttpCode(204)
  async deleteUser(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.admin.deleteUser(host, id);
  }

  @Get('games')
  games() {
    return this.admin.games();
  }

  @Post('games/:id/approve')
  @HttpCode(200)
  approveGame(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.approveGame(host, id);
  }

  @Post('games/:id/reject')
  @HttpCode(204)
  async rejectGame(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.admin.rejectGame(host, id);
  }

  @Delete('games/:id')
  @HttpCode(204)
  async deleteGame(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.admin.deleteGame(host, id);
  }

  @Put('contact')
  @HttpCode(204)
  async contact(
    @CurrentHost() host: Actor,
    @Body(new ZodPipe(ContactPhoneSchema)) body: ContactPhone,
  ) {
    await this.admin.setContactPhone(host, body.phone);
  }
}
