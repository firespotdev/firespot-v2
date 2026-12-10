import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Order, OrderDocument } from "../schemas/order.schema";
import { User, UserDocument } from "../schemas/user.schema";
import {
  applyChange,
  buildChange,
  ChangeEdit,
  ChangeRequest,
  OrderChangeError,
} from "./order-change";
import { formatOrderNumber } from "./order-money";
import { OrderNotifier } from "./order-notifier";
import { naira } from "./order-payment.service";
import { OrderActor, SellerCancelReason } from "./order-state";
import { OrderRefunder } from "./order-refunder";
import { transitionOrder } from "./order-transition";
import { runTransition, sellerActor } from "./seller-orders.service";

const BATCH = 50;
/** After a change applies, the shop still gets this long to confirm. */
const CONFIRM_AFTER_CHANGE_MS = 60 * 60_000;

export interface SendChangeInput {
  lines: ChangeEdit[];
  reason?: SellerCancelReason;
}

type Outcome = "accepted" | "expired";

/**
 * The shop lowers quantities or removes items on a new order; the customer
 * has an hour to accept or reject. Silence counts as accepting.
 */
/** Order lines as plain objects: spreading a Mongoose subdocument drops its fields. */
function plainItems(order: OrderDocument): Order["items"] {
  return typeof order.toObject === "function"
    ? (order.toObject() as unknown as Order).items
    : order.items;
}

@Injectable()
export class OrderChangeService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly refunder: OrderRefunder,
    private readonly notifier: OrderNotifier,
  ) {}

  async send(
    merchantId: string,
    id: string,
    input: SendChangeInput,
    now = new Date(),
  ): Promise<OrderDocument> {
    const order = await this.load(
      { merchantId: new Types.ObjectId(merchantId) },
      id,
    );
    if (order.status !== "new") {
      throw new BadRequestException("Only a new order can be changed");
    }
    if (order.changePending) {
      throw new BadRequestException(
        "Wait for the customer to answer your last change",
      );
    }
    let change: ChangeRequest;
    try {
      change = buildChange(order, input.lines, now, input.reason);
    } catch (error) {
      if (error instanceof OrderChangeError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    const updated = await this.orderModel
      .findOneAndUpdate(
        { _id: order._id, status: "new", changePending: false },
        {
          $set: { changePending: true, changeRequest: change },
          $push: {
            timeline: {
              type: "change_sent",
              at: now,
              actor: sellerActor(merchantId),
            },
          },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!updated) {
      throw new ConflictException(
        "This order just changed. Refresh and try again.",
      );
    }
    const shop = await this.shopName(updated.merchantId);
    await this.notifier.orderChanged(updated, {
      customer: [
        `${shop} changed order ${formatOrderNumber(updated.sequence)}`,
        `Accept it to get ${naira(change.refund)} back, or cancel for a full refund. If you don’t answer within an hour, the change applies.`,
      ],
    });
    return updated;
  }

  async accept(customerId: string, id: string, now = new Date()) {
    const order = await this.loadPending(customerId, id);
    return this.apply(
      order,
      "accepted",
      { kind: "customer", id: customerId },
      now,
    );
  }

  async reject(customerId: string, id: string, now = new Date()) {
    const order = await this.loadPending(customerId, id);
    const { order: cancelled } = await runTransition(() =>
      transitionOrder(
        this.orderModel,
        order,
        { type: "reject_change" },
        { at: now, actor: { kind: "customer", id: customerId } },
        { "changeRequest.status": "rejected", "changeRequest.answeredAt": now },
      ),
    );
    await this.refunder.full(cancelled);
    await this.notifier.orderChanged(cancelled, {
      seller: [
        `Order ${formatOrderNumber(cancelled.sequence)} was cancelled`,
        `${this.customer(cancelled)} didn’t accept your change, so the order was cancelled and refunded.`,
      ],
    });
    return cancelled;
  }

  /** Changes nobody answered within the hour apply on their own. */
  async applyDue(now: Date): Promise<number> {
    const due = await this.orderModel
      .find({
        status: "new",
        changePending: true,
        "changeRequest.deadline": { $lte: now },
      })
      .limit(BATCH)
      .exec();
    let applied = 0;
    for (const order of due) {
      try {
        await this.apply(order, "expired", { kind: "system" }, now);
        applied += 1;
      } catch {
        // Answered in the meantime, or it fails again on the next tick.
      }
    }
    return applied;
  }

  private async apply(
    order: OrderDocument,
    outcome: Outcome,
    actor: OrderActor,
    now: Date,
  ): Promise<OrderDocument> {
    const change = order.changeRequest;
    const earliest = new Date(now.getTime() + CONFIRM_AFTER_CHANGE_MS);
    const deadline =
      order.confirmDeadline && order.confirmDeadline > earliest
        ? order.confirmDeadline
        : earliest;
    const updated = await this.orderModel
      .findOneAndUpdate(
        { _id: order._id, status: "new", changePending: true },
        {
          $set: {
            items: applyChange(plainItems(order), change),
            subtotal: change.subtotal,
            vat: change.vat,
            total: change.total,
            changePending: false,
            confirmDeadline: deadline,
            "changeRequest.status": outcome,
            "changeRequest.answeredAt": now,
          },
          $push: {
            timeline: {
              type:
                outcome === "accepted" ? "change_accepted" : "change_applied",
              at: now,
              actor,
            },
          },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!updated) {
      throw new ConflictException(
        "This order just changed. Refresh and try again.",
      );
    }
    await this.refunder.forChange(updated, change.refund);
    await this.tellApplied(updated, outcome, change);
    return updated;
  }

  private async tellApplied(
    order: OrderDocument,
    outcome: Outcome,
    change: ChangeRequest,
  ) {
    const number = formatOrderNumber(order.sequence);
    const who = this.customer(order);
    if (outcome === "accepted") {
      await this.notifier.orderChanged(order, {
        seller: [
          `${who} accepted your change`,
          `Order ${number} is now ${naira(change.total)}. Confirm it to start preparing.`,
        ],
      });
      return;
    }
    await this.notifier.orderChanged(order, {
      customer: [
        `Order ${number} was changed`,
        `You didn’t answer in time, so the change applied. ${naira(change.refund)} is on its way back to you.`,
      ],
      seller: [
        `Your change to order ${number} applied`,
        `${who} didn’t answer in time. Confirm the order to start preparing.`,
      ],
    });
  }

  private async loadPending(customerId: string, id: string) {
    const order = await this.load(
      { customerUserId: new Types.ObjectId(customerId) },
      id,
    );
    if (
      order.status !== "new" ||
      !order.changePending ||
      !order.changeRequest
    ) {
      throw new BadRequestException("There is no change to answer");
    }
    return order;
  }

  private async load(owner: Record<string, Types.ObjectId>, id: string) {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException("Order not found");
    const order = await this.orderModel.findOne({ _id: id, ...owner }).exec();
    if (!order || order.status === "draft" || order.status === "archived") {
      throw new NotFoundException("Order not found");
    }
    return order;
  }

  private customer(order: OrderDocument) {
    return order.customerName || "The customer";
  }

  private async shopName(merchantId: Types.ObjectId): Promise<string> {
    const shop = await this.userModel
      .findById(merchantId)
      .select("businessName")
      .lean<{ businessName?: string }>()
      .exec();
    return shop?.businessName ?? "The shop";
  }
}
