import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Request,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import {
  CheckoutCartDto,
  CreateCheckoutDto,
  PayCheckoutDto,
} from "./dto/order-checkout.dto";
import { OrderCheckoutService } from "./order-checkout.service";

type AuthedRequest = { user: { userId: string } };

/** What a cart can be delivered with or picked up from. No sign-in. */
@ApiTags("orders")
@Controller("public/orders")
export class PublicOrderCheckoutController {
  constructor(private readonly checkout: OrderCheckoutService) {}

  @Post("checkout-choices")
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: "Delivery areas and pickup locations for a cart" })
  choices(@Body() dto: CheckoutCartDto) {
    return this.checkout.choices(dto);
  }
}

@ApiTags("orders")
@ApiBearerAuth()
@Controller("orders/checkout")
@UseGuards(JwtAuthGuard)
export class OrderCheckoutController {
  constructor(private readonly checkout: OrderCheckoutService) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Price the cart for the chosen delivery or pickup" })
  create(@Request() req: AuthedRequest, @Body() dto: CreateCheckoutDto) {
    return this.checkout.create(req.user.userId, dto);
  }

  @Get(":id")
  @ApiOperation({ summary: "A checkout and, once paid, its order" })
  get(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.checkout.get(req.user.userId, id);
  }

  @Post(":id/pay")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Pay with Paystack checkout or a saved card" })
  pay(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: PayCheckoutDto,
  ) {
    return this.checkout.pay(req.user.userId, id, dto);
  }
}
