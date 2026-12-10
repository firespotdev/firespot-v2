import {
  BadRequestException,
  GoneException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Order, OrderDocument } from "../schemas/order.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { HandOverDto } from "./dto/seller-order.dto";
import { OrderHandoverService } from "./order-handover.service";
import {
  isRiderLinkToken,
  newRiderLinkToken,
  riderLinkState,
  riderLinkUrl,
  RiderShop,
  toRiderView,
} from "./order-rider-link";
import { SellerOrdersService } from "./seller-orders.service";

const SHOP_FIELDS = "businessName fullPhoneNumber businessImageUrl";

/**
 * The rider's handover link: one page, no sign-in, for one order. It is made
 * when a rider order goes out and works until the order closes.
 */
@Injectable()
export class OrderRiderLinkService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly orders: SellerOrdersService,
    private readonly handover: OrderHandoverService,
  ) {}

  /** Sends the order out; a rider order gets its link at the same time. */
  async sendOut(merchantId: string, id: string) {
    const view = await this.orders.sendOut(merchantId, id);
    const order = await this.orders.load(merchantId, id);
    if (order.fulfilment.deliveredBy === "rider" && order.fulfilment.rider) {
      await this.ensureToken(order._id, order.fulfilment.rider.phone);
    }
    return view;
  }

  /** The link for the shop to share with its rider, made if it's missing. */
  async forSeller(merchantId: string, id: string) {
    const order = await this.orders.load(merchantId, id);
    const rider = order.fulfilment.rider;
    if (
      order.status !== "on_the_way" ||
      order.fulfilment.deliveredBy !== "rider" ||
      !rider
    ) {
      throw new BadRequestException(
        "Only an order out with a rider has a rider link",
      );
    }
    const token = await this.ensureToken(order._id, rider.phone);
    return { url: riderLinkUrl(token), phone: rider.phone };
  }

  async view(token: string) {
    const order = await this.byToken(token, "");
    return toRiderView(order, await this.shop(order), new Date());
  }

  /** The rider closes the order with the customer's QR or PIN. */
  async handOver(token: string, dto: HandOverDto) {
    const order = await this.byToken(token, "+pin +handoverToken");
    if (riderLinkState(order, new Date()) !== "delivery") {
      throw new GoneException(
        "This delivery is closed. Call the shop if you still have the package.",
      );
    }
    const closed = await this.handover.closeWithProof(order, dto, {
      kind: "rider",
      name: order.fulfilment.rider?.name,
    });
    return toRiderView(closed, await this.shop(order), new Date());
  }

  /** Makes the token once; a second call, or a race, keeps the first. */
  private async ensureToken(id: Types.ObjectId, phone: string) {
    const existing = await this.orderModel
      .findById(id)
      .select("+riderLinkToken")
      .lean<{ riderLinkToken?: string }>()
      .exec();
    if (existing?.riderLinkToken) return existing.riderLinkToken;
    const made = await this.orderModel
      .findOneAndUpdate(
        { _id: id, riderLinkToken: { $exists: false } },
        {
          $set: {
            riderLinkToken: newRiderLinkToken(),
            riderLink: { phone, createdAt: new Date() },
          },
        },
        { returnDocument: "after" },
      )
      .select("+riderLinkToken")
      .lean<{ riderLinkToken?: string }>()
      .exec();
    if (made?.riderLinkToken) return made.riderLinkToken;
    // Another request made it first: use theirs.
    const raced = await this.orderModel
      .findById(id)
      .select("+riderLinkToken")
      .lean<{ riderLinkToken?: string }>()
      .exec();
    if (!raced?.riderLinkToken) {
      throw new BadRequestException("Couldn't make the rider link. Try again.");
    }
    return raced.riderLinkToken;
  }

  private async byToken(token: string, fields: string) {
    if (!isRiderLinkToken(token)) {
      throw new NotFoundException("This link isn't valid");
    }
    const order = await this.orderModel
      .findOne({ riderLinkToken: token })
      .select(fields)
      .exec();
    if (!order) throw new NotFoundException("This link isn't valid");
    return order;
  }

  private async shop(order: OrderDocument): Promise<RiderShop> {
    const shop = await this.userModel
      .findById(order.merchantId)
      .select(SHOP_FIELDS)
      .lean<{
        businessName?: string;
        fullPhoneNumber?: string;
        businessImageUrl?: string;
      }>()
      .exec();
    return {
      name: shop?.businessName,
      phone: shop?.fullPhoneNumber,
      imageUrl: shop?.businessImageUrl,
    };
  }
}
