import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Request as NestRequest,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CHAT_UPLOAD_MAX_BYTES } from "./chat-format";
import { ChatsService } from "./chats.service";
import {
  ChatMessagesQueryDto,
  ListChatsQueryDto,
  SendChatMessageDto,
} from "./dto/chat.dto";

type AuthenticatedRequest = Request & { user: { userId: string } };

@ApiTags("chats")
@Controller("chats")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("JWT-auth")
export class ChatsController {
  constructor(private readonly chatsService: ChatsService) {}

  /** Your chats with shops (side=customer) or your shop's chats (side=shop). */
  @Get()
  list(
    @NestRequest() req: AuthenticatedRequest,
    @Query() query: ListChatsQueryDto,
  ) {
    return this.chatsService.list(req.user.userId, query.side, query.search);
  }

  /** Opens your chat with a shop, starting it if needed. */
  @Post("shops/:merchantId")
  openWithShop(
    @NestRequest() req: AuthenticatedRequest,
    @Param("merchantId") merchantId: string,
  ) {
    return this.chatsService.openWithShop(req.user.userId, merchantId);
  }

  /** Messages a shop directly, e.g. an enquiry from one of its posts. */
  @Post("shops/:merchantId/messages")
  sendToShop(
    @NestRequest() req: AuthenticatedRequest,
    @Param("merchantId") merchantId: string,
    @Body() dto: SendChatMessageDto,
  ) {
    return this.chatsService.sendToShop(req.user.userId, merchantId, dto);
  }

  @Get(":id")
  get(@NestRequest() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.chatsService.get(id, req.user.userId);
  }

  @Get(":id/messages")
  messages(
    @NestRequest() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Query() query: ChatMessagesQueryDto,
  ) {
    return this.chatsService.messages(id, req.user.userId, query.before);
  }

  @Post(":id/messages")
  send(
    @NestRequest() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() dto: SendChatMessageDto,
  ) {
    return this.chatsService.send(id, req.user.userId, dto);
  }

  /** Sends a photo or file (multipart field "file", up to 10 MB). */
  @Post(":id/attachments")
  @ApiConsumes("multipart/form-data")
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: CHAT_UPLOAD_MAX_BYTES } }),
  )
  upload(
    @NestRequest() req: AuthenticatedRequest,
    @Param("id") id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.chatsService.upload(id, req.user.userId, file);
  }

  @Post(":id/read")
  markRead(@NestRequest() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.chatsService.markRead(id, req.user.userId);
  }

  /** The shop archives this customer record. */
  @Post(":id/archive")
  archive(@NestRequest() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.chatsService.archive(id, req.user.userId);
  }
}
