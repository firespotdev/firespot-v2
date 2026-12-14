import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Order, OrderDocument } from "../schemas/order.schema";
import { Refund, RefundDocument } from "../schemas/refund.schema";
import { Spot } from "../schemas/spot.schema";
import { User, UserDocument } from "../schemas/user.schema";
import {
  ShopSummary,
  showsHandoverCode,
  toCustomerOrder,
  toOrderListItem,
} from "./order-view";
import { orderSpots } from "./order-spots";
import { saleRefunds } from "./order-sale-refunds";
import type { OrderStatus } from "./order-state";
import { OrderDisputesService } from "../reports/order-disputes.service";
import {
  PUBLIC_BADGE_FIELDS,
  publicBadge,
} from "../merchant-plans/public-badge";

type OrderRow = Order & { _id: Types.ObjectId; createdAt?: Date };

interface ShopRow {
  _id: Types.ObjectId;
  businessName?: string;
  merchantSlug?: string;
  businessImageUrl?: string;
  fullPhoneNumber?: string;
  planStatus?: string;
  verificationLevel?: string;
}

const SHOP_FIELDS = `businessName merchantSlug businessImageUrl fullPhoneNumber ${PUBLIC_BADGE_FIELDS}`;
const HIDDEN: OrderStatus[] = ["draft", "archived"];

const toShop = (shop?: ShopRow): ShopSummary => ({
  id: shop ? String(shop._id) : "",
  name: shop?.businessName,
  slug: shop?.merchantSlug,
  imageUrl: shop?.businessImageUrl,
  phone: shop?.fullPhoneNumber,
  verificationLevel: publicBadge(shop),
});

/** The orders a signed-in customer has placed, for Activity and tracking. */
@Injectable()
export class CustomerOrdersService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(Spot.name) private readonly spotModel: Model<Spot>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Refund.name)
    private readonly refundModel?: Model<RefundDocument>,
    private readonly disputes?: OrderDisputesService,
  ) {}

  async list(customerId: string) {
    const orders = await this.orderModel
      .find({
        customerUserId: new Types.ObjectId(customerId),
        status: { $nin: HIDDEN },
      })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean<OrderRow[]>()
      .exec();
    const [spots, shops] = await Promise.all([
      orderSpots(
        this.spotModel,
        orders.map((o) => o.spotId),
      ),
      this.shops(orders.map((o) => o.merchantId)),
    ]);
    return orders.map((order) => ({
      ...toOrderListItem(order, spots.get(String(order.spotId)) ?? {}),
      shop: toShop(shops.get(String(order.merchantId))),
    }));
  }

  async get(customerId: string, id: string) {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException("Order not found");
    const order = await this.orderModel
      .findOne({
        _id: id,
        customerUserId: new Types.ObjectId(customerId),
        status: { $nin: HIDDEN },
      })
      .lean<OrderRow>()
      .exec();
    if (!order) throw new NotFoundException("Order not found");
    // The PIN and QR secret are read only when the customer needs them.
    const secrets = showsHandoverCode(order)
      ? await this.orderModel
          .findById(order._id)
          .select("+pin +handoverToken")
          .lean<{ pin: string; handoverToken: string }>()
          .exec()
      : null;
    const [spots, shops, refunds, dispute] = await Promise.all([
      orderSpots(this.spotModel, [order.spotId]),
      this.shops([order.merchantId]),
      saleRefunds(this.refundModel, order.saleId),
      this.disputes?.forOrder(order._id) ?? null,
    ]);
    return {
      ...toCustomerOrder(
        { ...order, pin: secrets?.pin, handoverToken: secrets?.handoverToken },
        spots.get(String(order.spotId)) ?? {},
        toShop(shops.get(String(order.merchantId))),
      ),
      refunds,
      dispute,
      ...(this.disputes?.reportWindow(order, dispute) ?? { canReport: false }),
    };
  }

  private async shops(ids: Types.ObjectId[]) {
    const shops = await this.userModel
      .find({ _id: { $in: ids } })
      .select(SHOP_FIELDS)
      .lean<ShopRow[]>()
      .exec();
    return new Map(shops.map((shop) => [String(shop._id), shop]));
  }
}
