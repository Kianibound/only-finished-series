import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/auth.types';
import { MAX_AVATAR_BYTES } from './avatar.constants';
import { SetAvatarDto } from './dto/set-avatar.dto';
import { UpdateNameDto } from './dto/update-name.dto';
import { UsersService } from './users.service';
import type { UploadedAvatarFile } from './users.service';
import type {
  ContributionsResponse,
  UserProfileWithAvatar,
} from './users.types';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  getMe(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<UserProfileWithAvatar> {
    return this.usersService.getProfile(user.sub);
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: UpdateNameDto,
  ): Promise<UserProfileWithAvatar> {
    return this.usersService.updateName(user.sub, dto.name);
  }

  @Get('me/contributions')
  getContributions(
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ContributionsResponse> {
    return this.usersService.getContributions(user.sub);
  }

  @Put('me/avatar')
  setAvatar(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: SetAvatarDto,
  ): Promise<UserProfileWithAvatar> {
    return this.usersService.setAvatar(user.sub, dto.source, dto.starter);
  }

  @Post('me/avatar/upload')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_BYTES } }),
  )
  uploadAvatar(
    @CurrentUser() user: AccessTokenPayload,
    @UploadedFile() file: UploadedAvatarFile | undefined,
  ): Promise<UserProfileWithAvatar> {
    return this.usersService.uploadAvatar(user.sub, file);
  }
}

@Controller('users')
export class UsersAvatarController {
  constructor(private readonly usersService: UsersService) {}

  @Get(':id/avatar')
  async getAvatar(
    @Param('id', ParseIntPipe) id: number,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.usersService.resolveAvatar(id);

    if ('redirectUrl' in result) {
      response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      response.setHeader('Cache-Control', 'public, max-age=60');
      response.redirect(302, result.redirectUrl);
      return;
    }

    response.setHeader('Content-Type', result.mime);
    response.setHeader('Cache-Control', 'public, max-age=300');
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    response.send(result.buffer);
  }
}
