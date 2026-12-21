import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { EventsModule } from "../events/events.module";
import { PaymentCasesModule } from "../payment-cases/payment-cases.module";
import { SalesModule } from "../sales/sales.module";
import {
  OrderCheckout,
  OrderCheckoutSchema,
} from "../schemas/order-checkout.schema";
import {
  OrderCounter,
  OrderCounterSchema,
} from "../schemas/order-counter.schema";
import { OrderRider, OrderRiderSchema } from "../schemas/order-rider.schema";
import { Order, OrderSchema } from "../schemas/order.schema";
import { Product, ProductSchema } from "../schemas/product.schema";
import { Refund, RefundSchema } from "../schemas/refund.schema";
import { Sale, SaleSchema } from "../schemas/sale.schema";
import { Spot, SpotSchema } from "../schemas/spot.schema";
import { User, UserSchema } from "../schemas/user.schema";
import { FirebaseModule } from "../services/firebase/firebase.module";
import { UsersModule } from "../users/users.module";
import {
  OrderCheckoutController,
  PublicOrderCheckoutController,
} from "./order-checkout.controller";
import { OrderCancelService } from "./order-cancel.service";
import { OrderChangeService } from "./order-change.service";
import { OrderCheckoutService } from "./order-checkout.service";
import { OrderCompletionService } from "./order-completion.service";
import { OrderHandoverService } from "./order-handover.service";
import { CustomerOrdersController } from "./customer-orders.controller";
import { CustomerOrdersService } from "./customer-orders.service";
import { SellerOrdersService } from "./seller-orders.service";
import { OrderNotifier } from "./order-notifier";
import { OrderPayLinkRemindersService } from "./order-pay-link-reminders.service";
import { OrderPaymentService } from "./order-payment.service";
import { OrderRefunder } from "./order-refunder";
import { OrderSettingsService } from "./order-settings.service";
import { OrderTimersService } from "./order-timers.service";
import { OrderRiderLinkDeliveryService } from "./order-rider-link-delivery.service";
import { OrderRiderLinkService } from "./order-rider-link.service";
import { PublicRiderLinkController } from "./rider-link.controller";
import {
  OrderDraftsController,
  PublicOrderLinkController,
} from "./order-drafts.controller";
import { OrderDraftService } from "./order-draft.service";
import { OrdersController } from "./orders.controller";
import { ReportsModule } from "../reports/reports.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: OrderCounter.name, schema: OrderCounterSchema },
      { name: OrderCheckout.name, schema: OrderCheckoutSchema },
      { name: OrderRider.name, schema: OrderRiderSchema },
      { name: Product.name, schema: ProductSchema },
      { name: Refund.name, schema: RefundSchema },
      { name: Sale.name, schema: SaleSchema },
      { name: Spot.name, schema: SpotSchema },
      { name: User.name, schema: UserSchema },
    ]),
    EventsModule,
    FirebaseModule,
    PaymentCasesModule,
    ReportsModule,
    SalesModule,
    UsersModule,
  ],
  controllers: [
    OrderDraftsController,
    PublicOrderLinkController,
    OrdersController,
    OrderCheckoutController,
    PublicOrderCheckoutController,
    CustomerOrdersController,
    PublicRiderLinkController,
  ],
  providers: [
    OrderDraftService,
    OrderSettingsService,
    OrderCheckoutService,
    OrderPaymentService,
    OrderNotifier,
    OrderPayLinkRemindersService,
    OrderTimersService,
    OrderCompletionService,
    SellerOrdersService,
    OrderHandoverService,
    CustomerOrdersService,
    OrderRefunder,
    OrderCancelService,
    OrderChangeService,
    OrderRiderLinkService,
    OrderRiderLinkDeliveryService,
  ],
  exports: [OrderSettingsService, OrderPaymentService, OrderTimersService],
})
export class OrdersModule {}
