import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  OrderCheckout,
  OrderCheckoutDocument,
} from "../schemas/order-checkout.schema";
import {
  OrderCounter,
  OrderCounterDocument,
} from "../schemas/order-counter.schema";
import { Order, OrderDocument } from "../schemas/order.schema";
import { Spot } from "../schemas/spot.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { SaveDraftDto } from "./dto/order-draft.dto";
import { OrderCheckoutService } from "./order-checkout.service";
import {
  generateHandoverToken,
  generateOrderPin,
  nextOrderSequence,
} from "./order-codes";
import {
  isPayLinkToken,
  linkShop,
  newPayLinkToken,
  PAY_LINK_LIFETIME_MS,
  payBy,
  payLinkUrl,
  toPayLinkView,
} from "./order-pay-link";
import { formatOrderNumber } from "./order-money";
import { OrderNotifier } from "./order-notifier";
import { naira } from "./order-payment.service";
import { orderSpots } from "./order-spots";
import { transitionOrder } from "./order-transition";
import { runTransition, sellerActor } from "./seller-orders.service";

type Quote = Awaited<ReturnType<OrderCheckoutService["quote"]>>;

/** The seller's priced items, as stored on the order. */
const orderItems = (quote: Quote) =>
  quote.priced.map((line) => ({
    productId: new Types.ObjectId(line.productId),
    name: line.name,
    imageUrl: line.imageUrl,
    selectedVariant:
      line.valueIds.length > 0
        ? { label: line.variantLabel, valueIds: line.valueIds }
        : undefined,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    lineTotal: line.lineTotal,
  }));

/** The seller's delivery or pickup, or nothing when the customer chooses. */
const fulfilmentOf = (dto: SaveDraftDto, quote: Quote) =>
  dto.fulfilment
    ? {
        mode: dto.fulfilment.mode,
        deliveredBy: null,
        areaId: quote.picked?.areaId,
        areaName: quote.picked?.areaName,
        address: quote.picked?.address,
      }
    : { deliveredBy: null };

/**
 * Orders the seller creates and the customer pays from a link. The order is a
 * draft with its number from the start; paying the link makes it New.
 */
@Injectable()
export class OrderDraftService {
  private readonly logger = new Logger(OrderDraftService.name);

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(OrderCounter.name)
    private readonly counterModel: Model<OrderCounterDocument>,
    @InjectModel(OrderCheckout.name)
    private readonly checkoutModel: Model<OrderCheckoutDocument>,
    @InjectModel(Spot.name) private readonly spotModel: Model<Spot>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly checkout: OrderCheckoutService,
    private readonly notifier: OrderNotifier,
  ) {}

  /** Creates the order and its 24-hour payment link. */
  async create(merchantId: string, dto: SaveDraftDto) {
    const quote = await this.checkout.quote({ merchantId, ...dto });
    const now = new Date();
    const token = newPayLinkToken();
    const order = await this.orderModel.create({
      merchantId: new Types.ObjectId(merchantId),
      sequence: await nextOrderSequence(this.counterModel, merchantId),
      spotId: new Types.ObjectId(quote.spotId),
      source: "seller",
      customerName: dto.customerName || undefined,
      customerPhone: dto.customerPhone,
      items: orderItems(quote),
      fulfilment: fulfilmentOf(dto, quote),
      status: "draft",
      ...quote.totals,
      pin: generateOrderPin(),
      handoverToken: generateHandoverToken(),
      payLinkToken: token,
      payLink: this.newLink(dto, now),
      timeline: [{ type: "created", at: now, actor: sellerActor(merchantId) }],
    });
    // Not awaited: the seller also shares the link from their own phone.
    void this.textLink(order, token);
    return this.saved(order, token);
  }

  /** Changes an unpaid order and sends a fresh 24-hour link. */
  async update(merchantId: string, id: string, dto: SaveDraftDto) {
    const draft = await this.load(merchantId, id);
    const quote = await this.checkout.quote({ merchantId, ...dto });
    const now = new Date();
    const token = newPayLinkToken();
    const order = await this.orderModel
      .findOneAndUpdate(
        { _id: draft._id, status: "draft" },
        {
          $set: {
            spotId: new Types.ObjectId(quote.spotId),
            customerName: dto.customerName || undefined,
            customerPhone: dto.customerPhone,
            items: orderItems(quote),
            fulfilment: fulfilmentOf(dto, quote),
            ...quote.totals,
            payLinkToken: token,
            payLink: this.newLink(dto, now),
          },
          $push: {
            timeline: {
              type: "link_sent",
              at: now,
              actor: sellerActor(merchantId),
            },
          },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!order) throw new NotFoundException("This order has already been paid");
    await this.endOpenCheckouts(order._id);
    // Not awaited: the seller also shares the link from their own phone.
    void this.textLink(order, token);
    return this.saved(order, token);
  }

  /** The draft as the seller left it, to reopen it in Review. */
  async get(merchantId: string, id: string) {
    const draft = await this.load(merchantId, id, "+payLinkToken");
    const spots = await orderSpots(this.spotModel, [draft.spotId]);
    const place = spots.get(String(draft.spotId)) ?? {};
    const chooses = Boolean(draft.payLink?.customerChooses);
    return {
      id: String(draft._id),
      customerName: draft.customerName,
      customerPhone: draft.customerPhone,
      items: draft.items.map((item) => {
        const variant = item.selectedVariant as
          { label?: string; valueIds?: string[] } | undefined;
        return {
          productId: item.productId ? String(item.productId) : undefined,
          valueIds: variant?.valueIds ?? [],
          variantLabel: variant?.label,
          name: item.name,
          imageUrl: item.imageUrl,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
        };
      }),
      fulfilment: chooses
        ? null
        : {
            mode: draft.fulfilment.mode,
            areaId: draft.fulfilment.areaId,
            areaName: draft.fulfilment.areaName,
            address: draft.fulfilment.address,
            fee: draft.deliveryFee,
            spotId: String(draft.spotId),
            spotName: place.spotName,
          },
      payLink: draft.payLink,
      url: draft.payLinkToken ? payLinkUrl(draft.payLinkToken) : undefined,
    };
  }

  /** Archive: the link stops working. */
  async archive(merchantId: string, id: string) {
    const draft = await this.load(merchantId, id);
    const ctx = { at: new Date(), actor: sellerActor(merchantId) };
    await runTransition(() =>
      transitionOrder(this.orderModel, draft, { type: "archive" }, ctx),
    );
    await this.endOpenCheckouts(draft._id);
    return { id: String(draft._id), status: "archived" };
  }

  /** The customer's page for a payment link. No sign-in. */
  async view(token: string) {
    if (!isPayLinkToken(token)) {
      throw new NotFoundException("This payment link isn't valid");
    }
    const order = await this.orderModel.findOne({ payLinkToken: token }).exec();
    if (!order) throw new NotFoundException("This payment link isn't valid");
    const [shop, spots] = await Promise.all([
      this.userModel
        .findById(order.merchantId)
        .select("businessName merchantSlug businessImageUrl")
        .lean<{
          businessName?: string;
          merchantSlug?: string;
          businessImageUrl?: string;
        }>()
        .exec(),
      orderSpots(this.spotModel, [order.spotId]),
    ]);
    return toPayLinkView(
      order,
      {
        id: String(order.merchantId),
        name: shop?.businessName,
        slug: shop?.merchantSlug,
        imageUrl: shop?.businessImageUrl,
      },
      spots.get(String(order.spotId)) ?? {},
    );
  }

  private newLink(dto: SaveDraftDto, now: Date) {
    return {
      sentAt: now,
      expiresAt: new Date(now.getTime() + PAY_LINK_LIFETIME_MS),
      customerChooses: !dto.fulfilment,
    };
  }

  /** Texts the customer their payment link. */
  private async textLink(order: OrderDocument, token: string) {
    if (!order.payLink) return;
    try {
      const shop = await linkShop(this.userModel, order.merchantId);
      await this.notifier.text(
        order.customerPhone,
        `Order ${formatOrderNumber(order.sequence)} from ${shop.name}: ${naira(order.total)}. Pay by ${payBy(order.payLink.expiresAt, shop.timeZone)}: ${payLinkUrl(token)}`,
      );
    } catch (error) {
      this.logger.warn(`Payment link SMS failed: ${(error as Error).message}`);
    }
  }

  private saved(order: OrderDocument, token: string) {
    return {
      id: String(order._id),
      number: formatOrderNumber(order.sequence),
      total: order.total,
      expiresAt: order.payLink?.expiresAt,
      url: payLinkUrl(token),
    };
  }

  /** Customers part-way through paying an old link have to open it again. */
  private async endOpenCheckouts(orderId: Types.ObjectId) {
    await this.checkoutModel.updateMany(
      { draftOrderId: orderId, status: { $in: ["pending", "failed"] } },
      { $set: { expiresAt: new Date() } },
    );
  }

  private async load(merchantId: string, id: string, select?: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException("Order not found");
    }
    const query = this.orderModel.findOne({
      _id: new Types.ObjectId(id),
      merchantId: new Types.ObjectId(merchantId),
      status: "draft",
    });
    const draft = await (select ? query.select(select) : query).exec();
    if (!draft) throw new NotFoundException("This draft isn't open any more");
    return draft;
  }
}
