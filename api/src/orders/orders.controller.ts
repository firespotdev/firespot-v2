import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import {
  RefundOrderDto,
  SellerCancelDto,
  SendChangeDto,
} from "./dto/order-cancel.dto";
import { UpdateOrderSettingsDto } from "./dto/order-settings.dto";
import {
  AddRiderDto,
  ChooseDeliveryDto,
  HandOverDto,
  HandOverWithoutPinDto,
  OrderListQueryDto,
  TrackingNoteDto,
} from "./dto/seller-order.dto";
import { OrderCancelService } from "./order-cancel.service";
import { OrderChangeService } from "./order-change.service";
import { OrderHandoverService } from "./order-handover.service";
import { OrderRiderLinkService } from "./order-rider-link.service";
import { OrderSettingsService } from "./order-settings.service";
import { SellerOrdersService } from "./seller-orders.service";
import { OrderDisputesService } from "../reports/order-disputes.service";
import { DisputeReplyDto } from "./dto/dispute-reply.dto";

type AuthedRequest = { user: { userId: string } };

/** The shop's orders. Fixed paths come before :id so they aren't read as ids. */
@ApiTags("orders")
@ApiBearerAuth()
@Controller("orders")
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(
    private readonly settings: OrderSettingsService,
    private readonly orders: SellerOrdersService,
    private readonly handover: OrderHandoverService,
    private readonly riderLinks: OrderRiderLinkService,
    private readonly cancels: OrderCancelService,
    private readonly changes: OrderChangeService,
    private readonly disputes: OrderDisputesService,
  ) {}

  @Get("settings")
  @ApiOperation({ summary: "How the shop takes remote orders" })
  getSettings(@Request() req: AuthedRequest) {
    return this.settings.get(req.user.userId);
  }

  @Patch("settings")
  @ApiOperation({ summary: "Change how the shop takes remote orders" })
  updateSettings(
    @Request() req: AuthedRequest,
    @Body() dto: UpdateOrderSettingsDto,
  ) {
    return this.settings.update(req.user.userId, dto);
  }

  @Get("riders")
  @ApiOperation({ summary: "The shop's saved delivery riders" })
  riders(@Request() req: AuthedRequest) {
    return this.orders.riders(req.user.userId);
  }

  @Post("riders")
  @ApiOperation({ summary: "Save a delivery rider" })
  addRider(@Request() req: AuthedRequest, @Body() dto: AddRiderDto) {
    return this.orders.addRider(req.user.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: "The shop's orders on one tab, with tab counts" })
  list(@Request() req: AuthedRequest, @Query() query: OrderListQueryDto) {
    return this.orders.list(req.user.userId, query);
  }

  @Get(":id")
  @ApiOperation({ summary: "One order, as the shop sees it" })
  get(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.orders.get(req.user.userId, id);
  }

  @Post(":id/confirm")
  @ApiOperation({ summary: "Confirm a new order and hold its stock" })
  confirm(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.orders.confirm(req.user.userId, id);
  }

  @Patch(":id/delivery")
  @ApiOperation({ summary: "Choose who delivers the order" })
  chooseDelivery(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: ChooseDeliveryDto,
  ) {
    return this.orders.chooseDelivery(req.user.userId, id, dto);
  }

  @Patch(":id/tracking")
  @ApiOperation({ summary: "Add tracking details for the customer" })
  tracking(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: TrackingNoteDto,
  ) {
    return this.orders.setTrackingNote(req.user.userId, id, dto.note);
  }

  @Post(":id/ready")
  @ApiOperation({ summary: "Mark the order packed and ready" })
  ready(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.orders.markReady(req.user.userId, id);
  }

  @Post(":id/send-out")
  @ApiOperation({ summary: "Send a ready delivery order out" })
  sendOut(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.riderLinks.sendOut(req.user.userId, id);
  }

  @Post(":id/rider-link")
  @ApiOperation({ summary: "The rider's handover link, to share or resend" })
  riderLink(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.riderLinks.forSeller(req.user.userId, id);
  }

  @Post(":id/rider-link/resend")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: "Text the rider their handover link again" })
  resendRiderLink(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.riderLinks.resend(req.user.userId, id);
  }

  @Post(":id/hand-over")
  @ApiOperation({ summary: "Close the order with the customer's QR or PIN" })
  handOver(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: HandOverDto,
  ) {
    return this.handover.handOver(req.user.userId, id, dto);
  }

  @Post(":id/hand-over-without-pin")
  @UseInterceptors(FileInterceptor("photo"))
  @ApiOperation({ summary: "Close the order without a scan or PIN" })
  handOverWithoutPin(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: HandOverWithoutPinDto,
    @UploadedFile() photo?: Express.Multer.File,
  ) {
    return this.handover.handOverWithoutPin(req.user.userId, id, dto, photo);
  }

  @Post(":id/cancel")
  @ApiOperation({ summary: "Cancel the order with a reason and refund it" })
  async cancel(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: SellerCancelDto,
  ) {
    const order = await this.cancels.sellerCancel(
      req.user.userId,
      id,
      dto.reason,
    );
    return this.orders.view(order);
  }

  @Post(":id/change")
  @ApiOperation({ summary: "Lower quantities or remove items on a new order" })
  async change(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: SendChangeDto,
  ) {
    const order = await this.changes.send(req.user.userId, id, dto);
    return this.orders.view(order);
  }

  @Post(":id/refund")
  @ApiOperation({ summary: "Refund a completed order in full or in part" })
  async refund(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: RefundOrderDto,
  ) {
    const order = await this.cancels.refundCompleted(req.user.userId, id, dto);
    return this.orders.view(order);
  }

  @Post(":id/dispute/reply")
  @UseInterceptors(FileInterceptor("proof"))
  @ApiOperation({
    summary: "Answer a customer's dispute with a note and proof",
  })
  async replyToDispute(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: DisputeReplyDto,
    @UploadedFile() proof?: Express.Multer.File,
  ) {
    await this.disputes.reply(req.user.userId, id, dto.note, proof?.buffer);
    return this.orders.get(req.user.userId, id);
  }
}
