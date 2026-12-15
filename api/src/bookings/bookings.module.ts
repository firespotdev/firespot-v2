import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { SalesModule } from "../sales/sales.module";
import {
  BookingCounter,
  BookingCounterSchema,
} from "../schemas/booking-counter.schema";
import { Booking, BookingSchema } from "../schemas/booking.schema";
import {
  ProductCategory,
  ProductCategorySchema,
} from "../schemas/product-category.schema";
import { Product, ProductSchema } from "../schemas/product.schema";
import { User, UserSchema } from "../schemas/user.schema";
import { UsersModule } from "../users/users.module";
import { BookingPaymentService } from "./booking-payment.service";
import { BookingShopService } from "./booking-shop.service";
import {
  BookingsController,
  PublicBookingsController,
} from "./bookings.controller";
import { BookingsService } from "./bookings.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: BookingCounter.name, schema: BookingCounterSchema },
      { name: Product.name, schema: ProductSchema },
      { name: ProductCategory.name, schema: ProductCategorySchema },
      { name: User.name, schema: UserSchema },
    ]),
    SalesModule,
    UsersModule,
  ],
  controllers: [PublicBookingsController, BookingsController],
  providers: [BookingShopService, BookingsService, BookingPaymentService],
  exports: [BookingPaymentService],
})
export class BookingsModule {}
