import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { OrderRider, OrderRiderDocument } from "../schemas/order-rider.schema";
import { Order, OrderDocument } from "../schemas/order.schema";
import { Product, ProductDocument } from "../schemas/product.schema";
import { Refund, RefundDocument } from "../schemas/refund.schema";
import { Sale } from "../schemas/sale.schema";
import { Spot } from "../schemas/spot.schema";
import { User, UserDocument } from "../schemas/user.schema";
import {
  AddRiderDto,
  ChooseDeliveryDto,
  OrderListQueryDto,
} from "./dto/seller-order.dto";
import { formatOrderNumber } from "./order-money";
import { OrderNotifier, type Message } from "./order-notifier";
import { localPhone, siteUrl } from "../services/sms/customer-sms";
import { OrderEvent, OrderStatus, OrderTransitionError } from "./order-state";
import { orderSpots } from "./order-spots";
import { saleRefunds } from "./order-sale-refunds";
import { reserveStock, releaseStock } from "./order-stock";
import { transitionOrder } from "./order-transition";
import {
  ORDER_TABS,
  OrderTab,
  toOrderListItem,
  toSellerOrder,
} from "./order-view";
import { OrderDisputesService } from "../reports/order-disputes.service";

const LIST_LIMIT = 100;
const ACTIVE: OrderStatus[] = ["new", "preparing", "ready", "on_the_way"];

export const sellerActor = (merchantId: string) => ({
  kind: "seller" as const,
  id: merchantId,
});

/** Turns a refused or raced state change into the right HTTP error. */
export async function runTransition<T>(work: () => Promise<T | null>) {
  try {
    const result = await work();
    if (result === null) {
      throw new ConflictException(
        "This order just changed. Refresh and try again.",
      );
    }
    return result;
  } catch (error) {
    if (error instanceof OrderTransitionError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}

/** The shop's side of an order, from New through Ready and sending it out. */
/** What the customer is told at a step; nothing when it isn't their news. */
type StepNews = { customer?: Message; customerSms?: string };

const orderQrUrl = (order: OrderDocument) =>
  siteUrl(`/activity/orders/${String(order._id)}/qr`);

@Injectable()
export class SellerOrdersService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(OrderRider.name)
    private readonly riderModel: Model<OrderRiderDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    @InjectModel(Spot.name) private readonly spotModel: Model<Spot>,
    @InjectModel(Sale.name) private readonly saleModel: Model<Sale>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly notifier: OrderNotifier,
    @InjectModel(Refund.name)
    private readonly refundModel?: Model<RefundDocument>,
    private readonly disputes?: OrderDisputesService,
  ) {}

  async list(merchantId: string, query: OrderListQueryDto) {
    const tab: OrderTab = query.tab ?? "new";
    const merchant = new Types.ObjectId(merchantId);
    const filter: Record<string, unknown> = {
      merchantId: merchant,
      status: { $in: ORDER_TABS[tab] },
    };
    const search = query.q?.trim();
    if (search) {
      const sequence = Number(search.replace(/^#/, ""));
      const name = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i",
      );
      filter.$or = [
        ...(Number.isInteger(sequence) && sequence > 0 ? [{ sequence }] : []),
        { customerName: name },
      ];
    }
    const [orders, counts] = await Promise.all([
      this.orderModel
        .find(filter)
        .sort(
          tab === "drafts"
            ? { "payLink.sentAt": -1 }
            : { paidAt: tab === "new" ? 1 : -1, createdAt: -1 },
        )
        .limit(LIST_LIMIT)
        .lean<Array<Order & { _id: Types.ObjectId; createdAt?: Date }>>()
        .exec(),
      this.tabCounts(merchant),
    ]);
    const spots = await orderSpots(
      this.spotModel,
      orders.map((o) => o.spotId),
    );
    return {
      tab,
      counts,
      orders: orders.map((order) =>
        toOrderListItem(order, spots.get(String(order.spotId)) ?? {}),
      ),
    };
  }

  async get(merchantId: string, id: string) {
    const order = await this.load(merchantId, id);
    return this.view(order);
  }

  async confirm(merchantId: string, id: string) {
    const order = await this.load(merchantId, id);
    const ctx = { at: new Date(), actor: sellerActor(merchantId) };
    // Check the move is allowed before touching stock.
    if (order.status !== "new" || order.changePending) {
      await runTransition(() =>
        transitionOrder(this.orderModel, order, { type: "confirm" }, ctx),
      );
    }
    const held = await reserveStock(
      this.productModel,
      order.spotId,
      order.items
        .filter((item) => item.productId)
        .map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
    );
    if (!held) {
      throw new BadRequestException(
        "Some items are no longer in stock here. Cancel the order or change it instead.",
      );
    }
    const applied = await transitionOrder(
      this.orderModel,
      order,
      { type: "confirm" },
      ctx,
      { confirmDeadline: null },
    ).catch(async (error: unknown) => {
      await this.putBack(order);
      throw error;
    });
    if (!applied) {
      await this.putBack(order);
      throw new ConflictException(
        "This order just changed. Refresh and try again.",
      );
    }
    const shop = await this.shopName(merchantId);
    await this.notifier.orderChanged(applied.order, {
      customer: [
        `Order ${formatOrderNumber(order.sequence)} confirmed`,
        `${shop} is preparing your order.`,
      ],
    });
    return this.view(applied.order);
  }

  async chooseDelivery(merchantId: string, id: string, dto: ChooseDeliveryDto) {
    const order = await this.load(merchantId, id);
    if (order.fulfilment.mode !== "delivery") {
      throw new BadRequestException("This is a pickup order");
    }
    if (!["new", "preparing", "ready"].includes(order.status)) {
      throw new BadRequestException("The order has already gone out");
    }
    let rider: { riderId: Types.ObjectId; name: string; phone: string } | null =
      null;
    if (dto.by === "rider") {
      const saved = dto.riderId
        ? await this.riderModel
            .findOne({ _id: dto.riderId, merchantId: order.merchantId })
            .lean<OrderRider & { _id: Types.ObjectId }>()
            .exec()
        : null;
      if (!saved) throw new BadRequestException("Choose a rider");
      rider = { riderId: saved._id, name: saved.name, phone: saved.phone };
    }
    const updated = await this.orderModel
      .findOneAndUpdate(
        { _id: order._id, status: { $in: ["new", "preparing", "ready"] } },
        {
          $set: {
            "fulfilment.deliveredBy": dto.by,
            "fulfilment.rider": rider,
          },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!updated) throw new ConflictException("The order has already gone out");
    this.notifier.emit(updated.merchantId, "order.updated", { id });
    return this.view(updated);
  }

  async setTrackingNote(merchantId: string, id: string, note: string) {
    const order = await this.load(merchantId, id);
    const updated = await this.orderModel
      .findOneAndUpdate(
        { _id: order._id },
        { $set: { "fulfilment.trackingNote": note.trim() } },
        { returnDocument: "after" },
      )
      .exec();
    return this.view(updated ?? order);
  }

  async markReady(merchantId: string, id: string) {
    return this.simpleStep(
      merchantId,
      id,
      { type: "mark_ready" },
      async (order, shop) => {
        if (order.fulfilment.mode !== "pickup") return {};
        const number = formatOrderNumber(order.sequence);
        const spots = await orderSpots(this.spotModel, [order.spotId]);
        const spot = spots.get(String(order.spotId))?.spotName;
        const place = spot && spot !== shop ? `${shop}, ${spot}` : shop;
        return {
          customer: [
            `Order ${number} is ready`,
            `Collect it at ${shop}. Show your order QR when you get there.`,
          ],
          customerSms: `Order ${number} is ready at ${place}. Show your order QR: ${orderQrUrl(order)}`,
        };
      },
    );
  }

  async sendOut(merchantId: string, id: string) {
    return this.simpleStep(
      merchantId,
      id,
      { type: "send_out" },
      (order, shop) => {
        const rider = order.fulfilment.rider;
        const number = formatOrderNumber(order.sequence);
        const carrier = rider
          ? ` with ${rider.name}, ${localPhone(rider.phone)}`
          : "";
        return {
          customer: [
            `Order ${number} is on the way`,
            rider
              ? `${rider.name} (${rider.phone}) is bringing your order from ${shop}. Have your order QR ready.`
              : `${shop} is bringing your order. Have your order QR ready.`,
          ],
          customerSms: `Your order ${number} from ${shop} is on the way${carrier}. Have your order QR ready: ${orderQrUrl(order)}`,
        };
      },
    );
  }

  async riders(merchantId: string) {
    const riders = await this.riderModel
      .find({ merchantId: new Types.ObjectId(merchantId) })
      .sort({ createdAt: -1 })
      .lean<Array<OrderRider & { _id: Types.ObjectId }>>()
      .exec();
    return riders.map((r) => ({
      id: String(r._id),
      name: r.name,
      phone: r.phone,
    }));
  }

  async addRider(merchantId: string, dto: AddRiderDto) {
    const rider = await this.riderModel
      .findOneAndUpdate(
        { merchantId: new Types.ObjectId(merchantId), phone: dto.phone },
        { $set: { name: dto.name.trim() } },
        { upsert: true, returnDocument: "after" },
      )
      .exec();
    return { id: String(rider._id), name: rider.name, phone: rider.phone };
  }

  /** The order with the shop's own fields, or 404 for anyone else's. */
  async load(merchantId: string, id: string): Promise<OrderDocument> {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException("Order not found");
    const order = await this.orderModel
      .findOne({ _id: id, merchantId: new Types.ObjectId(merchantId) })
      .exec();
    if (!order || order.status === "draft" || order.status === "archived") {
      throw new NotFoundException("Order not found");
    }
    return order;
  }

  async view(order: OrderDocument) {
    const [spots, visits, refunds, dispute] = await Promise.all([
      orderSpots(this.spotModel, [order.spotId]),
      this.visits(order),
      saleRefunds(this.refundModel, order.saleId),
      this.disputes?.forOrder(order._id) ?? null,
    ]);
    return {
      ...toSellerOrder(
        order.toObject() as Order & { _id: Types.ObjectId },
        spots.get(String(order.spotId)) ?? {},
        { visits },
      ),
      refunds,
      dispute,
    };
  }

  private async simpleStep(
    merchantId: string,
    id: string,
    event: OrderEvent,
    message: (
      order: OrderDocument,
      shop: string,
    ) => StepNews | Promise<StepNews>,
  ) {
    const order = await this.load(merchantId, id);
    const applied = await runTransition(() =>
      transitionOrder(this.orderModel, order, event, {
        at: new Date(),
        actor: sellerActor(merchantId),
      }),
    );
    await this.notifier.orderChanged(
      applied.order,
      await message(applied.order, await this.shopName(merchantId)),
    );
    return this.view(applied.order);
  }

  private putBack(order: OrderDocument) {
    return releaseStock(
      this.productModel,
      order.spotId,
      order.items
        .filter((item) => item.productId)
        .map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
    );
  }

  private async tabCounts(merchantId: Types.ObjectId) {
    const rows = await this.orderModel
      .aggregate<{ _id: string; count: number }>([
        { $match: { merchantId, status: { $in: ACTIVE } } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .exec();
    const by = new Map(rows.map((row) => [row._id, row.count]));
    return {
      new: by.get("new") ?? 0,
      ongoing: ORDER_TABS.ongoing.reduce((sum, s) => sum + (by.get(s) ?? 0), 0),
    };
  }

  /** Times the customer has bought here: past sales plus open orders. */
  private async visits(order: OrderDocument): Promise<number> {
    if (!order.customerUserId) return 1;
    const [sales, open] = await Promise.all([
      this.saleModel.countDocuments({
        merchantId: order.merchantId,
        customerUserId: order.customerUserId,
        status: "CONFIRMED",
      }),
      this.orderModel.countDocuments({
        merchantId: order.merchantId,
        customerUserId: order.customerUserId,
        status: { $in: ACTIVE },
      }),
    ]);
    return Math.max(1, sales + open);
  }

  private async shopName(merchantId: string): Promise<string> {
    const shop = await this.userModel
      .findById(merchantId)
      .select("businessName")
      .lean<{ businessName?: string }>()
      .exec();
    return shop?.businessName ?? "The shop";
  }
}
