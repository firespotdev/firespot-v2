import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { Report, ReportSchema } from "../schemas/report.schema";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";
import { UsersModule } from "../users/users.module";
import { Sale, SaleSchema } from "../schemas/sale.schema";
import { User, UserSchema } from "../schemas/user.schema";
import { Order, OrderSchema } from "../schemas/order.schema";
import { OrderDisputesService } from "./order-disputes.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Report.name, schema: ReportSchema },
      { name: Sale.name, schema: SaleSchema },
      { name: User.name, schema: UserSchema },
      { name: Order.name, schema: OrderSchema },
    ]),
    UsersModule,
  ],
  controllers: [ReportsController],
  providers: [ReportsService, OrderDisputesService],
  exports: [ReportsService, OrderDisputesService],
})
export class ReportsModule {}
