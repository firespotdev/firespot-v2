import {
  MerchantCustomer,
  MerchantCustomerSchema,
} from "../schemas/merchant-customer.schema";
import { Refund, RefundSchema } from "../schemas/refund.schema";
import { BookingChangesService } from "./booking-changes.service";
import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { EventsModule } from "../events/events.module";
import { PaymentCasesModule } from "../payment-cases/payment-cases.module";
import { SalesModule } from "../sales/sales.module";
import { FirebaseModule } from "../services/firebase/firebase.module";
import { SmsModule } from "../services/sms/sms.module";
import {
  BookingCounter,
  BookingCounterSchema,
} from "../schemas/booking-counter.schema";
import { Booking, BookingSchema } from "../schemas/booking.schema";
import {
  BookingBlock,
  BookingBlockSchema,
} from "../schemas/booking-block.schema";
import {
  ProductCategory,
  ProductCategorySchema,
} from "../schemas/product-category.schema";
import { Product, ProductSchema } from "../schemas/product.schema";
import { User, UserSchema } from "../schemas/user.schema";
import { UsersModule } from "../users/users.module";
import { BookingDecisionsService } from "./booking-decisions.service";
import { BookingMoneyService } from "./booking-money.service";
import { BookingNotifier } from "./booking-notifier";
import { BookingOverrunService } from "./booking-overrun.service";
import { BookingPaymentService } from "./booking-payment.service";
import { BookingRefunder } from "./booking-refunder";
import { Spot, SpotSchema } from "../schemas/spot.schema";
import { BookingBalanceService } from "./booking-balance.service";
import { BookingDayService } from "./booking-day.service";
import { BookingCalendarService } from "./booking-calendar.service";
import { BookingCreateService } from "./booking-create.service";
import { BookingQuotesService } from "./booking-quotes.service";
import { CloudinaryService } from "../users/services/cloudinary.service";
import { BookingRemindersService } from "./booking-reminders.service";
import { BookingPlacesService } from "./booking-places.service";
import { BookingShopService } from "./booking-shop.service";
import { BookingTimersService } from "./booking-timers.service";
import {
  BookingsController,
  PublicBookingsController,
  ShopBookingsController,
} from "./bookings.controller";
import { BookingsService } from "./bookings.service";
import { ShopBookingsService } from "./shop-bookings.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: BookingCounter.name, schema: BookingCounterSchema },
      { name: BookingBlock.name, schema: BookingBlockSchema },
      { name: Product.name, schema: ProductSchema },
      { name: ProductCategory.name, schema: ProductCategorySchema },
      { name: User.name, schema: UserSchema },
      { name: Spot.name, schema: SpotSchema },
      { name: Refund.name, schema: RefundSchema },
      { name: MerchantCustomer.name, schema: MerchantCustomerSchema },
    ]),
    EventsModule,
    FirebaseModule,
    SmsModule,
    SalesModule,
    PaymentCasesModule,
    UsersModule,
  ],
  controllers: [
    PublicBookingsController,
    BookingsController,
    ShopBookingsController,
  ],
  providers: [
    BookingShopService,
    BookingsService,
    BookingPaymentService,
    BookingNotifier,
    BookingOverrunService,
    BookingRefunder,
    BookingMoneyService,
    BookingDecisionsService,
    ShopBookingsService,
    BookingCalendarService,
    BookingCreateService,
    BookingQuotesService,
    CloudinaryService,
    BookingTimersService,
    BookingPlacesService,
    BookingDayService,
    BookingBalanceService,
    BookingChangesService,
    BookingRemindersService,
  ],
  exports: [BookingPaymentService, BookingTimersService, BookingBalanceService],
})
export class BookingsModule {}
