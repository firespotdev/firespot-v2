import { timingSafeEqual } from "crypto";
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Order, OrderDocument } from "../schemas/order.schema";
import { CloudinaryService } from "../users/services/cloudinary.service";
import { HandOverDto, HandOverWithoutPinDto } from "./dto/seller-order.dto";
import { OrderCompletionService } from "./order-completion.service";
import { checkPin } from "./order-pin";
import { NoPinHandover, OrderActor } from "./order-state";
import { transitionOrder } from "./order-transition";
import {
  runTransition,
  sellerActor,
  SellerOrdersService,
} from "./seller-orders.service";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const sameSecret = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Closing an order at the door or the counter: the customer's QR, their
 * 4-digit PIN, or no PIN with a reason, the collector's name and a photo.
 */
@Injectable()
export class OrderHandoverService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    private readonly orders: SellerOrdersService,
    private readonly completion: OrderCompletionService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async handOver(merchantId: string, id: string, dto: HandOverDto) {
    await this.orders.load(merchantId, id);
    const order = await this.withSecrets(id);
    const closed = await this.closeWithProof(
      order,
      dto,
      sellerActor(merchantId),
    );
    return this.orders.view(closed);
  }

  /** The order with its PIN and QR secret, which are never selected by default. */
  async withSecrets(id: string | Types.ObjectId): Promise<OrderDocument> {
    const order = await this.orderModel
      .findById(id)
      .select("+pin +handoverToken")
      .exec();
    if (!order) throw new BadRequestException("Order not found");
    return order;
  }

  /**
   * Closes the order with the customer's QR or PIN, for whoever is at the
   * door: the shop, its staff or the rider on the link.
   */
  async closeWithProof(
    order: OrderDocument,
    dto: HandOverDto,
    actor: OrderActor,
  ): Promise<OrderDocument> {
    if (!dto.token === !dto.pin) {
      throw new BadRequestException("Scan the QR or enter the PIN");
    }
    if (dto.token) {
      if (!sameSecret(dto.token, order.handoverToken)) {
        throw new BadRequestException(
          "This QR is for a different order. Check the order number with the customer.",
        );
      }
      return this.complete(order, { method: "qr" }, actor);
    }

    const now = new Date();
    const check = checkPin(order, order.pin, dto.pin, now);
    if (check.result === "locked") {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: "Too many wrong tries. PIN entry is locked for now.",
          lockedUntil: check.lockedUntil,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (check.result === "wrong") {
      await this.orderModel.updateOne({ _id: order._id }, { $set: check.next });
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: "Wrong PIN",
        triesLeft: check.triesLeft,
        lockedUntil: check.next.pinLockedUntil ?? undefined,
      });
    }
    return this.complete(order, { method: "pin" }, actor);
  }

  async handOverWithoutPin(
    merchantId: string,
    id: string,
    dto: HandOverWithoutPinDto,
    photo?: Express.Multer.File,
  ) {
    if (!photo?.buffer?.length) {
      throw new BadRequestException("Take a photo of the person collecting");
    }
    if (photo.size > MAX_PHOTO_BYTES || !photo.mimetype?.startsWith("image/")) {
      throw new BadRequestException("The photo must be an image under 8 MB");
    }
    const order = await this.orders.load(merchantId, id);
    const upload = await this.cloudinary.uploadEvidence(
      photo.buffer,
      "flare/order-handover",
    );
    const noPin: NoPinHandover = {
      reason: dto.reason,
      collectorName: dto.collectorName.trim(),
      photoUrl: upload.url,
    };
    const closed = await this.complete(
      order,
      { method: "no_pin", noPin },
      sellerActor(merchantId),
    );
    return this.orders.view(closed);
  }

  private async complete(
    order: OrderDocument,
    how: { method: "qr" | "pin" | "no_pin"; noPin?: NoPinHandover },
    actor: OrderActor,
  ): Promise<OrderDocument> {
    const applied = await runTransition(() =>
      transitionOrder(
        this.orderModel,
        order,
        { type: "hand_over", ...how },
        { at: new Date(), actor },
        { wrongPinTries: 0, pinLockedUntil: null },
      ),
    );
    await this.completion.finish(applied.order);
    return applied.order;
  }
}
