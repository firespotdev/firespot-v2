import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { generateReference } from "../common/reference";
import {
  getCollectEligibility,
  PLAN_STATE_PROJECTION,
} from "../merchant-plans/constants/plans";
import { firespotChargeKobo } from "../payments/fees";
import { SalesService } from "../sales/sales.service";
import {
  OrderCheckout,
  OrderCheckoutDocument,
} from "../schemas/order-checkout.schema";
import { Order, OrderDocument } from "../schemas/order.schema";
import { Product, ProductDocument } from "../schemas/product.schema";
import { Spot, SpotDocument } from "../schemas/spot.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { PaystackService } from "../users/services/paystack.service";
import {
  CheckoutCartDto,
  CheckoutFulfilmentDto,
  CreateCheckoutDto,
  PayCheckoutDto,
} from "./dto/order-checkout.dto";
import {
  CheckoutRuleError,
  checkoutChoices,
  priceLines,
  takesOrders,
  type CartLine,
  type CheckoutChoices,
  type PricingProduct,
  type PricingSpot,
} from "./order-checkout-rules";
import { formatOrderNumber, orderTotals, VAT_RATE } from "./order-money";
import { OrderPaymentService, verifiedPayment } from "./order-payment.service";
import {
  getMerchantPaystackChannels,
  type PaystackCollectionChannel,
} from "../payments/paystack-collection-channels";
import { getEffectiveTier } from "../merchant-plans/constants/plans";
import { OrderSettingsService } from "./order-settings.service";
import { NOT_A_SERVICE } from "../products/service-rules";

/**
 * The cart behind a payment link: the seller's items, and the seller's
 * delivery or pickup unless they left it to the customer.
 */
function linkCart(
  link: OrderDocument,
  chosen: CheckoutFulfilmentDto,
): CreateCheckoutDto {
  const { fulfilment } = link;
  return {
    merchantId: String(link.merchantId),
    items: link.items
      .filter((item) => item.productId)
      .map((item) => ({
        productId: String(item.productId),
        quantity: item.quantity,
        valueIds:
          (item.selectedVariant as { valueIds?: string[] } | undefined)
            ?.valueIds ?? [],
      })),
    fulfilment: link.payLink?.customerChooses
      ? chosen
      : {
          mode: fulfilment.mode,
          areaId: fulfilment.areaId,
          address: fulfilment.address,
          spotId:
            fulfilment.mode === "pickup" ? String(link.spotId) : undefined,
        },
  };
}

/** How long a priced cart can be paid before the customer starts again. */
const CHECKOUT_LIFETIME_MS = 60 * 60_000;

const RECHECK_MS = 5_000;
const PAYMENT_FAILED_REASON =
  "Your payment couldn’t be completed. Try again or use another payment method.";

export type PayResult =
  | { status: "redirect"; authorizationUrl: string }
  | { status: "paid"; orderId?: string };

type MerchantRecord = Pick<
  UserDocument,
  | "_id"
  | "businessName"
  | "merchantSlug"
  | "businessImageUrl"
  | "paystackSubaccountCode"
  | "savedCardsCheckoutEnabled"
  | "paystackCollectionEnabled"
  | "paystackCollectionChannels"
>;

/** A customer's checkout: what they can choose, the priced cart, paying it. */
@Injectable()
export class OrderCheckoutService {
  private readonly logger = new Logger(OrderCheckoutService.name);

  constructor(
    @InjectModel(OrderCheckout.name)
    private readonly checkoutModel: Model<OrderCheckoutDocument>,
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    @InjectModel(Spot.name) private readonly spotModel: Model<SpotDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly settings: OrderSettingsService,
    private readonly sales: SalesService,
    private readonly paystack: PaystackService,
    private readonly payments: OrderPaymentService,
  ) {}

  /** Delivery areas and pickup locations for a cart. No sign-in needed. */
  async choices(dto: CheckoutCartDto) {
    const { merchant, settings, spots, products, lines } =
      await this.loadCart(dto);
    const choices = checkoutChoices({ settings, spots, products, lines });
    return {
      merchantName: merchant.businessName ?? "",
      takesOrders: takesOrders(settings),
      canPayOnline: this.canPayOnline(merchant),
      vatRate: VAT_RATE,
      shoppingSpot: choices.shoppingSpot
        ? this.spotView(choices.shoppingSpot)
        : null,
      delivery: choices.delivery,
      pickup: choices.pickup,
    };
  }

  /**
   * Prices a cart the way checkout does. With no fulfilment it is a seller's
   * draft that leaves delivery or pickup to the customer: no fee yet, and it
   * belongs to the location the shop sells from.
   */
  async quote(dto: CheckoutCartDto & { fulfilment?: CheckoutFulfilmentDto }) {
    const { merchant, settings, spots, products, lines } =
      await this.loadCart(dto);
    if (!takesOrders(settings)) {
      throw new UnprocessableEntityException(
        "This shop isn't taking orders online yet",
      );
    }
    if (!this.canPayOnline(merchant)) {
      throw new UnprocessableEntityException(
        "This shop can't take online payments right now",
      );
    }
    const priced = this.rule(() =>
      priceLines(products, lines, String(merchant._id)),
    );
    const choices = checkoutChoices({ settings, spots, products, lines });
    if (!dto.fulfilment) this.assertSomeOptionFits(choices);
    const picked = dto.fulfilment
      ? this.pickFulfilment(dto.fulfilment, choices)
      : null;
    const spotId = picked?.spotId ?? choices.shoppingSpot?._id;
    if (!spotId) {
      throw new UnprocessableEntityException("This shop has no open location");
    }
    const totals = orderTotals({
      items: priced,
      deliveryFee: picked?.fee ?? 0,
    });
    return { merchant, priced, picked, spotId, totals };
  }

  async create(customerId: string, dto: CreateCheckoutDto) {
    const link = dto.linkToken ? await this.openLink(dto.linkToken) : null;
    const cart = link ? linkCart(link, dto.fulfilment) : dto;
    if (customerId === cart.merchantId) {
      throw new ForbiddenException("You can't order from your own shop");
    }
    const customer = await this.userModel
      .findById(customerId)
      .select("fullName fullPhoneNumber")
      .exec();
    if (!customer?.fullPhoneNumber) {
      throw new ForbiddenException("Add your phone number to order");
    }
    if (link && !link.payLink?.customerChooses) {
      const open = await this.openLinkCheckout(link, customerId);
      if (open)
        return this.view(open, await this.merchantRecord(cart.merchantId));
    }
    const { merchant, priced, picked, spotId, totals } = await this.quote(cart);

    const checkout = await this.checkoutModel.create({
      merchantId: merchant._id,
      customerUserId: customer._id,
      customerName: customer.fullName ?? link?.customerName,
      customerPhone: customer.fullPhoneNumber,
      spotId: new Types.ObjectId(spotId),
      items: priced.map((line) => ({
        ...line,
        productId: new Types.ObjectId(line.productId),
      })),
      fulfilment: {
        mode: cart.fulfilment.mode,
        areaId: picked?.areaId,
        areaName: picked?.areaName,
        address: picked?.address,
      },
      ...totals,
      status: "pending",
      draftOrderId: link?._id,
      // A payment link is payable until it expires; a cart for an hour.
      expiresAt:
        link?.payLink?.expiresAt ?? new Date(Date.now() + CHECKOUT_LIFETIME_MS),
    });
    return this.view(checkout, merchant);
  }

  /** The seller's order behind a payment link, while it can still be paid. */
  private async openLink(token: string): Promise<OrderDocument> {
    const order = await this.orderModel.findOne({ payLinkToken: token }).exec();
    if (!order || order.status !== "draft" || !order.payLink) {
      throw new GoneException("This payment link no longer works");
    }
    if (order.payLink.expiresAt.getTime() <= Date.now()) {
      throw new GoneException("This payment link has expired");
    }
    return order;
  }

  /** Opening the same link again picks up the customer's unpaid checkout. */
  private openLinkCheckout(link: OrderDocument, customerId: string) {
    return this.checkoutModel
      .findOne({
        draftOrderId: link._id,
        customerUserId: new Types.ObjectId(customerId),
        status: { $in: ["pending", "failed"] },
        expiresAt: { $gt: new Date() },
      })
      .sort({ createdAt: -1 })
      .exec();
  }

  async get(customerId: string, checkoutId: string) {
    const found = await this.ownCheckout(customerId, checkoutId);
    const checkout = (await this.refresh(found)) ?? found;
    const merchant = await this.merchantRecord(String(checkout.merchantId));
    return this.view(checkout, merchant);
  }

  /**
   * While the customer waits on the result page, ask Paystack how the current
   * attempt went, at most every few seconds, so a decline shows without
   * waiting for a webhook.
   */
  private async refresh(
    checkout: OrderCheckoutDocument,
  ): Promise<OrderCheckoutDocument | null> {
    const reference = checkout.paystackReference;
    if (checkout.status !== "pending" || !reference) return null;
    const claimed = await this.checkoutModel
      .findOneAndUpdate(
        {
          _id: checkout._id,
          status: "pending",
          $or: [
            { lastCheckedAt: { $exists: false } },
            { lastCheckedAt: { $lte: new Date(Date.now() - RECHECK_MS) } },
          ],
        },
        { $set: { lastCheckedAt: new Date() } },
      )
      .exec();
    if (!claimed) return null;
    const verified = await verifiedPayment(this.paystack, reference);
    if (verified?.status === "success") {
      await this.payments.confirmPayment(reference, verified);
    } else if (verified?.status === "failed") {
      await this.payments.failPayment(reference, PAYMENT_FAILED_REASON);
    } else {
      return null;
    }
    return this.checkoutModel.findById(checkout._id).exec();
  }

  async pay(
    customerId: string,
    checkoutId: string,
    dto: PayCheckoutDto,
  ): Promise<PayResult> {
    const checkout = await this.ownCheckout(customerId, checkoutId);
    if (checkout.status === "paid") {
      return { status: "paid", orderId: checkout.orderId?.toString() };
    }
    if (checkout.expiresAt.getTime() < Date.now()) {
      throw new UnprocessableEntityException(
        "This order has expired. Go back to the shop and check out again.",
      );
    }
    const settled = await this.settlePreviousAttempt(checkout);
    if (settled) return settled;
    // A picked channel needs a new Paystack page limited to it.
    if (
      !dto.cardId &&
      !dto.channel &&
      checkout.status === "pending" &&
      checkout.authorizationUrl
    ) {
      return {
        status: "redirect",
        authorizationUrl: checkout.authorizationUrl,
      };
    }

    const merchant = await this.merchantRecord(String(checkout.merchantId));
    if (!merchant.paystackSubaccountCode) {
      throw new UnprocessableEntityException(
        "This shop can't take online payments right now",
      );
    }
    const channel = dto.cardId
      ? undefined
      : this.paystackChannel(merchant, dto.channel);
    // A still-open Paystack page stays payable: its reference is kept and
    // its share of the daily limit is given back before the new attempt.
    const latest = await this.checkoutModel.findById(checkout._id).exec();
    if (latest) await this.payments.releaseHold(latest);
    const previous = latest?.paystackReference;
    const reference = generateReference("CHK-", 12);
    const dayKey = await this.sales.reserveOrderCollection(
      String(merchant._id),
      checkout.total,
    );
    const claimed = await this.checkoutModel
      .findOneAndUpdate(
        {
          _id: checkout._id,
          status: { $in: ["pending", "failed"] },
          orderId: null,
        },
        {
          $set: {
            status: "pending",
            paystackReference: reference,
            capReservationDay: dayKey,
            capReservationAmount: checkout.total,
            capReservationStatus: "active",
          },
          $unset: { authorizationUrl: 1, failureReason: 1 },
          ...(previous ? { $addToSet: { previousReferences: previous } } : {}),
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!claimed) {
      await this.sales.releaseOrderCollection(
        merchant._id,
        dayKey,
        checkout.total,
      );
      throw new UnprocessableEntityException(
        "This order is already being paid",
      );
    }

    try {
      return dto.cardId
        ? await this.chargeSavedCard(claimed, merchant, customerId, dto.cardId)
        : await this.startPaystack(claimed, merchant, customerId, channel);
    } catch (error) {
      await this.payments.failPayment(
        reference,
        (error as Error).message || "Payment could not start",
      );
      throw error;
    }
  }

  // ---- helpers --------------------------------------------------------

  /**
   * The channel Paystack opens on, as for QR payments: Lite shops get their
   * one channel; others get the one picked, if the shop has it turned on.
   */
  private paystackChannel(
    merchant: MerchantRecord,
    requested?: PaystackCollectionChannel,
  ): PaystackCollectionChannel | undefined {
    const enabled = getMerchantPaystackChannels(merchant);
    const channel =
      getEffectiveTier(merchant as never) === "LITE" ? enabled[0] : requested;
    if (channel && !enabled.includes(channel)) {
      throw new BadRequestException(
        "That payment channel is not currently available.",
      );
    }
    return channel;
  }

  private async startPaystack(
    checkout: OrderCheckoutDocument,
    merchant: MerchantRecord,
    customerId: string,
    channel?: PaystackCollectionChannel,
  ): Promise<PayResult> {
    const customer = await this.userModel
      .findById(customerId)
      .select("fullPhoneNumber")
      .exec();
    const session = await this.paystack.initializeTransaction({
      email: this.sales.paystackEmailFor(customer),
      amount: Math.round(checkout.total * 100),
      reference: checkout.paystackReference ?? "",
      callbackUrl: this.callbackUrl(checkout),
      subaccount: merchant.paystackSubaccountCode,
      transactionCharge: firespotChargeKobo(checkout.total),
      bearer: "subaccount",
      channels: channel ? [channel] : undefined,
      metadata: {
        type: "order",
        checkoutId: String(checkout._id),
        merchantId: String(merchant._id),
        payerUserId: customerId,
      },
    });
    await this.checkoutModel.updateOne(
      { _id: checkout._id, paystackReference: checkout.paystackReference },
      { $set: { authorizationUrl: session.authorizationUrl } },
    );
    return { status: "redirect", authorizationUrl: session.authorizationUrl };
  }

  private async chargeSavedCard(
    checkout: OrderCheckoutDocument,
    merchant: MerchantRecord,
    customerId: string,
    cardId: string,
  ): Promise<PayResult> {
    if (merchant.savedCardsCheckoutEnabled === false) {
      throw new ForbiddenException("Saved cards can't be used at this shop");
    }
    const customer = await this.userModel
      .findById(customerId)
      .select("+savedCards.authorizationCode fullPhoneNumber savedCards")
      .exec();
    const card = (customer?.savedCards ?? []).find(
      (candidate) => String(candidate._id) === cardId,
    );
    if (!card?.authorizationCode || card.reusable !== true) {
      throw new BadRequestException("That card can't be charged");
    }
    const reference = checkout.paystackReference ?? "";
    const amountKobo = Math.round(checkout.total * 100);
    const charge = await this.paystack.chargeAuthorization({
      email: card.email || this.sales.paystackEmailFor(customer),
      amount: amountKobo,
      authorizationCode: card.authorizationCode,
      reference,
      subaccount: merchant.paystackSubaccountCode,
      transactionCharge: firespotChargeKobo(checkout.total),
      bearer: "subaccount",
      metadata: {
        type: "order",
        checkoutId: String(checkout._id),
        merchantId: String(merchant._id),
        payerUserId: customerId,
      },
    });
    if (!charge.success) {
      throw new BadRequestException(charge.message || "Your card was declined");
    }
    const verified = await verifiedPayment(this.paystack, reference);
    const order = await this.payments.confirmPayment(reference, {
      id: verified?.id,
      status: "success",
      reference,
      amount: verified?.amount ?? amountKobo,
      currency: verified?.currency ?? "NGN",
      channel: "card",
      paid_at: verified?.paid_at,
    });
    return { status: "paid", orderId: order?._id?.toString() };
  }

  /**
   * Before a new attempt replaces the last one, ask Paystack how the last one
   * went: if it was paid, the order is made instead of charging twice.
   */
  private async settlePreviousAttempt(
    checkout: OrderCheckoutDocument,
  ): Promise<PayResult | null> {
    const reference = checkout.paystackReference;
    if (!reference || checkout.status !== "pending") return null;
    const verified = await verifiedPayment(this.paystack, reference);
    if (verified?.status === "success") {
      const order = await this.payments.confirmPayment(reference, verified);
      return { status: "paid", orderId: order?._id?.toString() };
    }
    // Paystack calls any unfinished page abandoned, even one the customer can
    // still pay, so anything short of success leaves the attempt open.
    return null;
  }

  private pickFulfilment(
    fulfilment: CheckoutFulfilmentDto,
    choices: CheckoutChoices,
  ) {
    if (fulfilment.mode === "delivery") {
      const area = choices.delivery?.areas.find(
        (candidate) => candidate.id === fulfilment.areaId,
      );
      if (!area || area.fee === null || !choices.shoppingSpot) {
        throw new BadRequestException("This shop doesn't deliver there");
      }
      this.assertInStock(choices.delivery?.missing ?? []);
      return {
        spotId: choices.shoppingSpot._id,
        fee: area.fee,
        areaId: area.id,
        areaName: area.name,
        address: (fulfilment.address ?? "").trim(),
      };
    }
    const spot = choices.pickup.find(
      (candidate) => candidate.spotId === fulfilment.spotId,
    );
    if (!spot) {
      throw new BadRequestException("Pickup isn't available at that location");
    }
    this.assertInStock(spot.missing);
    return { spotId: spot.spotId, fee: 0 };
  }

  /** Leaving the choice to the customer needs one option that can fill it. */
  private assertSomeOptionFits(choices: CheckoutChoices) {
    const options = [
      ...(choices.delivery ? [choices.delivery.missing] : []),
      ...choices.pickup.map((spot) => spot.missing),
    ];
    if (
      options.length === 0 ||
      options.some((missing) => missing.length === 0)
    ) {
      return;
    }
    const missing = [...new Set(options.flat())];
    throw new UnprocessableEntityException(
      `${missing.join(", ")} ${missing.length === 1 ? "isn't" : "aren't"} in stock for delivery or pickup`,
    );
  }

  private assertInStock(missing: string[]) {
    if (missing.length === 0) return;
    throw new UnprocessableEntityException(
      `${missing.join(", ")} ${missing.length === 1 ? "isn't" : "aren't"} in stock there`,
    );
  }

  private async loadCart(dto: CheckoutCartDto) {
    const merchant = await this.merchantRecord(dto.merchantId);
    const settings = await this.settings.get(dto.merchantId).catch(() => {
      throw new NotFoundException("Shop not found");
    });
    const productIds = [...new Set(dto.items.map((item) => item.productId))];
    const [spotDocs, productDocs] = await Promise.all([
      this.spotModel
        .find({ merchantId: merchant._id, isActive: true })
        .select("name address isActive isPrimary pickupEnabled")
        .lean<SpotRow[]>()
        .exec(),
      this.productModel
        .find({
          _id: { $in: productIds.map((id) => new Types.ObjectId(id)) },
          ...NOT_A_SERVICE,
        })
        .select(
          "merchantId name imageUrl price isArchived options variantPriceOverrides excludedVariantKeys stock",
        )
        .lean<ProductRow[]>()
        .exec(),
    ]);
    const lines: CartLine[] = dto.items.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
      valueIds: item.valueIds ?? [],
    }));
    return {
      merchant,
      settings,
      spots: spotDocs.map(toPricingSpot),
      products: productDocs.map(toPricingProduct),
      lines,
    };
  }

  private async merchantRecord(merchantId: string): Promise<MerchantRecord> {
    if (!Types.ObjectId.isValid(merchantId)) {
      throw new NotFoundException("Shop not found");
    }
    const merchant = await this.userModel
      .findById(merchantId)
      .select(
        `${PLAN_STATE_PROJECTION} businessName merchantSlug businessImageUrl paystackSubaccountCode savedCardsCheckoutEnabled paystackCollectionEnabled paystackCollectionChannels`,
      )
      .exec();
    if (!merchant) throw new NotFoundException("Shop not found");
    return merchant;
  }

  private canPayOnline(merchant: MerchantRecord): boolean {
    return (
      Boolean(merchant.paystackSubaccountCode) &&
      getCollectEligibility(merchant as never).canCollect
    );
  }

  private async ownCheckout(customerId: string, checkoutId: string) {
    if (!Types.ObjectId.isValid(checkoutId)) {
      throw new NotFoundException("Order not found");
    }
    const checkout = await this.checkoutModel
      .findOne({
        _id: new Types.ObjectId(checkoutId),
        customerUserId: new Types.ObjectId(customerId),
      })
      .exec();
    if (!checkout) throw new NotFoundException("Order not found");
    return checkout;
  }

  private rule<T>(run: () => T): T {
    try {
      return run();
    } catch (error) {
      if (error instanceof CheckoutRuleError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  private callbackUrl(checkout: OrderCheckoutDocument): string {
    const frontend = (
      process.env.FRONTEND_URL || "https://lite.firespot.co"
    ).replace(/\/$/, "");
    return `${frontend}/checkout/status?id=${String(checkout._id)}`;
  }

  private spotView(spot: PricingSpot) {
    return { id: spot._id, name: spot.name, address: spot.address };
  }

  private async view(
    checkout: OrderCheckoutDocument,
    merchant: MerchantRecord,
  ) {
    const order = checkout.orderId
      ? await this.orderModel
          .findById(checkout.orderId)
          .select("sequence status")
          .lean<{ sequence: number; status: string }>()
          .exec()
      : null;
    const spot =
      checkout.fulfilment.mode === "pickup"
        ? await this.spotModel
            .findById(checkout.spotId)
            .select("name address")
            .lean<{ name: string; address?: string }>()
            .exec()
        : null;
    return {
      id: String(checkout._id),
      status: checkout.status,
      failureReason: checkout.failureReason,
      merchant: {
        id: String(merchant._id),
        name: merchant.businessName,
        slug: merchant.merchantSlug,
        imageUrl: merchant.businessImageUrl,
        acceptsSavedCards: merchant.savedCardsCheckoutEnabled !== false,
        paystackChannels: getMerchantPaystackChannels(merchant),
      },
      items: checkout.items.map((item) => ({
        productId: String(item.productId),
        name: item.name,
        imageUrl: item.imageUrl,
        variantLabel: item.variantLabel,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
      itemCount: checkout.items.reduce((sum, item) => sum + item.quantity, 0),
      fulfilment: {
        mode: checkout.fulfilment.mode,
        areaName: checkout.fulfilment.areaName,
        address: checkout.fulfilment.address,
        spotName: spot?.name,
        spotAddress: spot?.address,
      },
      subtotal: checkout.subtotal,
      vatRate: checkout.vatRate,
      vat: checkout.vat,
      deliveryFee: checkout.deliveryFee,
      total: checkout.total,
      createdAt: checkout.createdAt,
      expiresAt: checkout.expiresAt,
      order: order
        ? {
            id: String(checkout.orderId),
            number: formatOrderNumber(order.sequence),
            status: order.status,
          }
        : null,
    };
  }
}

interface SpotRow {
  _id: Types.ObjectId;
  name: string;
  address?: string;
  isActive?: boolean;
  isPrimary?: boolean;
  pickupEnabled?: boolean;
}

interface ProductRow extends Omit<
  PricingProduct,
  "_id" | "merchantId" | "stock"
> {
  _id: Types.ObjectId;
  merchantId: Types.ObjectId;
  stock?: Array<{ spotId: Types.ObjectId; quantity: number }>;
}

function toPricingSpot(spot: SpotRow): PricingSpot {
  return {
    _id: String(spot._id),
    name: spot.name,
    address: spot.address,
    isActive: spot.isActive !== false,
    isPrimary: Boolean(spot.isPrimary),
    pickupEnabled: spot.pickupEnabled,
  };
}

function toPricingProduct(product: ProductRow): PricingProduct {
  return {
    ...product,
    _id: String(product._id),
    merchantId: String(product.merchantId),
    stock: product.stock?.map((entry) => ({
      spotId: String(entry.spotId),
      quantity: entry.quantity,
    })),
  };
}
