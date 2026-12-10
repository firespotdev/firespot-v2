import {
  OrderCheckout,
  OrderCheckoutSchema,
} from '../schemas/order-checkout.schema'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';
import { Sale, SaleSchema } from '../schemas/sale.schema';
import { User, UserSchema } from '../schemas/user.schema';
import { QRKit, QRKitSchema } from '../schemas/qrkit.schema';
import { EventsModule } from '../events/events.module';
import { FirebaseModule } from '../services/firebase/firebase.module';

import {
  MerchantCustomer,
  MerchantCustomerSchema,
} from '../schemas/merchant-customer.schema';
import { Product, ProductSchema } from '../schemas/product.schema';
import { UsersModule } from '../users/users.module';
import { AccountLinkingModule } from '../account-linking/account-linking.module';
import { CustomersModule } from '../customers/customers.module';
import { MerchantReferralsModule } from '../merchant-referrals/merchant-referrals.module';
import {
  DailyCollectionUsage,
  DailyCollectionUsageSchema,
} from '../schemas/daily-collection-usage.schema';
import {
  PaystackPaymentAttempt,
  PaystackPaymentAttemptSchema,
} from '../schemas/paystack-payment-attempt.schema';
import {
  MerchantSaleDraft,
  MerchantSaleDraftSchema,
} from '../schemas/merchant-sale-draft.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Sale.name, schema: SaleSchema },
      { name: User.name, schema: UserSchema },
      { name: QRKit.name, schema: QRKitSchema },
      { name: MerchantCustomer.name, schema: MerchantCustomerSchema },
      { name: Product.name, schema: ProductSchema },
      {
        name: DailyCollectionUsage.name,
        schema: DailyCollectionUsageSchema,
      },
      {
        name: PaystackPaymentAttempt.name,
        schema: PaystackPaymentAttemptSchema,
      },
      {
        name: MerchantSaleDraft.name,
        schema: MerchantSaleDraftSchema,
      },
      { name: OrderCheckout.name, schema: OrderCheckoutSchema },
    ]),
    EventsModule,
    FirebaseModule,
    UsersModule,
    AccountLinkingModule,
    CustomersModule,
    MerchantReferralsModule,
  ],
  controllers: [SalesController],
  providers: [SalesService],
  exports: [SalesService],
})
export class SalesModule {}
