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
import { formatOrderNumber } from "./order-money";
import { OrderNotifier } from "./order-notifier";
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
    private readonly notifier: OrderNotifier,
  ) {}

  /** Sends the order out; a rider is texted their link at the same time. */
  async sendOut(merchantId: string, id: string) {
    const view = await this.orders.sendOut(merchantId, id);
    const order = await this.orders.load(merchantId, id);
    const rider = order.fulfilment.rider;
    if (order.fulfilment.deliveredBy !== "rider" || !rider) return view;
    await this.textRider(order, rider.phone);
    return this.orders.view(await this.orders.load(merchantId, id));
  }

  /** Texts the rider the same link again. */
  async resend(merchantId: string, id: string) {
    const { order, phone } = await this.withRider(merchantId, id);
    await this.textRider(order, phone);
    return this.orders.view(await this.orders.load(merchantId, id));
  }

  /** The link for the shop to share with its rider, made if it's missing. */
  async forSeller(merchantId: string, id: string) {
    const { order, phone } = await this.withRider(merchantId, id);
    const token = await this.ensureToken(order._id, phone);
    return { url: riderLinkUrl(token), phone };
  }

  private async withRider(merchantId: string, id: string) {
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
    return { order, phone: rider.phone };
  }

  /** A rider who opened the link has it, whatever the SMS provider says. */
  private async markOpened(order: OrderDocument) {
    if (!order.riderLink || order.riderLink.deliveredAt) return;
    await this.orderModel
      .updateOne(
        { _id: order._id, "riderLink.deliveredAt": null },
        { $set: { "riderLink.deliveredAt": new Date() } },
      )
      .exec();
  }

  /** Texts the link and records whether the provider took it. */
  private async textRider(order: OrderDocument, phone: string) {
    const token = await this.ensureToken(order._id, phone);
    const shop = await this.shop(order);
    const place = order.fulfilment.address ?? order.fulfilment.areaName;
    const { sent, messageId } = await this.notifier.send(
      phone,
      `${shop.name ?? "A shop"} has a delivery for you. Order ${formatOrderNumber(order.sequence)}${place ? ` to ${place}` : ""}. Open this at the door to hand it over: ${riderLinkUrl(token)}`,
    );
    const update = sent
      ? {
          $set: {
            "riderLink.sentAt": new Date(),
            ...(messageId ? { "riderLink.messageId": messageId } : {}),
          },
          $unset: {
            "riderLink.failedAt": 1,
            "riderLink.deliveredAt": 1,
            ...(messageId ? {} : { "riderLink.messageId": 1 }),
          },
        }
      : {
          $set: { "riderLink.failedAt": new Date() },
          $unset: {
            "riderLink.sentAt": 1,
            "riderLink.messageId": 1,
            "riderLink.deliveredAt": 1,
          },
        };
    await this.orderModel.updateOne({ _id: order._id }, update).exec();
  }

  async view(token: string) {
    const order = await this.byToken(token, "");
    await this.markOpened(order);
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
