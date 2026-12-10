import {
  Controller,
  Get,
  Param,
  Post,
  Request,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CustomerOrdersService } from "./customer-orders.service";
import { OrderCancelService } from "./order-cancel.service";
import { OrderChangeService } from "./order-change.service";

type AuthedRequest = { user: { userId: string } };

@ApiTags("orders")
@ApiBearerAuth()
@Controller("my-orders")
@UseGuards(JwtAuthGuard)
export class CustomerOrdersController {
  constructor(
    private readonly orders: CustomerOrdersService,
    private readonly cancels: OrderCancelService,
    private readonly changes: OrderChangeService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Orders the signed-in customer has placed" })
  list(@Request() req: AuthedRequest) {
    return this.orders.list(req.user.userId);
  }

  @Get(":id")
  @ApiOperation({
    summary: "One of the customer's orders, with its PIN when due",
  })
  get(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.orders.get(req.user.userId, id);
  }

  @Post(":id/cancel")
  @ApiOperation({ summary: "Cancel an order the shop hasn't confirmed yet" })
  async cancel(@Request() req: AuthedRequest, @Param("id") id: string) {
    await this.cancels.customerCancel(req.user.userId, id);
    return this.orders.get(req.user.userId, id);
  }

  @Post(":id/change/accept")
  @ApiOperation({
    summary: "Accept the shop's change and get the difference back",
  })
  async acceptChange(@Request() req: AuthedRequest, @Param("id") id: string) {
    await this.changes.accept(req.user.userId, id);
    return this.orders.get(req.user.userId, id);
  }

  @Post(":id/change/reject")
  @ApiOperation({
    summary: "Reject the shop's change and cancel for a full refund",
  })
  async rejectChange(@Request() req: AuthedRequest, @Param("id") id: string) {
    await this.changes.reject(req.user.userId, id);
    return this.orders.get(req.user.userId, id);
  }
}
