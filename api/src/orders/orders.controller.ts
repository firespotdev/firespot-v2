import {
  Body,
  Controller,
  Get,
  Patch,
  Request,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { UpdateOrderSettingsDto } from "./dto/order-settings.dto";
import { OrderSettingsService } from "./order-settings.service";

@ApiTags("orders")
@ApiBearerAuth()
@Controller("orders")
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(private readonly settings: OrderSettingsService) {}

  @Get("settings")
  @ApiOperation({ summary: "How the shop takes remote orders" })
  getSettings(@Request() req: { user: { userId: string } }) {
    return this.settings.get(req.user.userId);
  }

  @Patch("settings")
  @ApiOperation({ summary: "Change how the shop takes remote orders" })
  updateSettings(
    @Request() req: { user: { userId: string } },
    @Body() dto: UpdateOrderSettingsDto,
  ) {
    return this.settings.update(req.user.userId, dto);
  }
}
