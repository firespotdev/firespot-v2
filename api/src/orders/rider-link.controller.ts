import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { HandOverDto } from "./dto/seller-order.dto";
import { OrderRiderLinkService } from "./order-rider-link.service";

/** The rider's handover page. No sign-in: the link's secret is the access. */
@ApiTags("Rider link")
@Controller("public/rider-links")
export class PublicRiderLinkController {
  constructor(private readonly riderLinks: OrderRiderLinkService) {}

  @Get(":token")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: "The delivery the rider is carrying" })
  view(@Param("token") token: string) {
    return this.riderLinks.view(token);
  }

  @Post(":token/hand-over")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Hand over with the customer's QR or PIN" })
  handOver(@Param("token") token: string, @Body() dto: HandOverDto) {
    return this.riderLinks.handOver(token, dto);
  }
}
