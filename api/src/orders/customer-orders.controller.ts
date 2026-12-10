import { Controller, Get, Param, Request, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CustomerOrdersService } from "./customer-orders.service";

type AuthedRequest = { user: { userId: string } };

@ApiTags("orders")
@ApiBearerAuth()
@Controller("my-orders")
@UseGuards(JwtAuthGuard)
export class CustomerOrdersController {
  constructor(private readonly orders: CustomerOrdersService) {}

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
}
