import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Request,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { SaveDraftDto } from "./dto/order-draft.dto";
import { OrderDraftService } from "./order-draft.service";

type AuthedRequest = { user: { userId: string } };

/** Orders the shop creates and sends the customer a payment link for. */
@ApiTags("orders")
@ApiBearerAuth()
@Controller("orders/drafts")
@UseGuards(JwtAuthGuard)
export class OrderDraftsController {
  constructor(private readonly drafts: OrderDraftService) {}

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: "Create an order and its 24-hour payment link" })
  create(@Request() req: AuthedRequest, @Body() dto: SaveDraftDto) {
    return this.drafts.create(req.user.userId, dto);
  }

  @Get(":id")
  @ApiOperation({ summary: "An unpaid order, to change and resend it" })
  get(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.drafts.get(req.user.userId, id);
  }

  @Put(":id")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: "Change an unpaid order and send a fresh link" })
  update(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: SaveDraftDto,
  ) {
    return this.drafts.update(req.user.userId, id, dto);
  }

  @Post(":id/archive")
  @HttpCode(200)
  @ApiOperation({ summary: "Archive an unpaid order; its link stops working" })
  archive(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.drafts.archive(req.user.userId, id);
  }
}

/** The customer's page for a seller-created order. No sign-in to view. */
@ApiTags("orders")
@Controller("public/order-links")
export class PublicOrderLinkController {
  constructor(private readonly drafts: OrderDraftService) {}

  @Get(":token")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: "The order behind a payment link" })
  view(@Param("token") token: string) {
    return this.drafts.view(token);
  }
}
