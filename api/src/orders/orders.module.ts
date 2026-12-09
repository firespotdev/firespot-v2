import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { Order, OrderSchema } from "../schemas/order.schema";
import {
  OrderCounter,
  OrderCounterSchema,
} from "../schemas/order-counter.schema";
import { User, UserSchema } from "../schemas/user.schema";
import { OrderSettingsService } from "./order-settings.service";
import { OrdersController } from "./orders.controller";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: OrderCounter.name, schema: OrderCounterSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [OrdersController],
  providers: [OrderSettingsService],
  exports: [OrderSettingsService],
})
export class OrdersModule {}
