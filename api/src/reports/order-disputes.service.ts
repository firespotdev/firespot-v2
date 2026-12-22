import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { formatOrderNumber } from "../orders/order-money";
import { Order, OrderDocument } from "../schemas/order.schema";
import { Report, ReportDocument } from "../schemas/report.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { FirebaseService } from "../services/firebase/firebase.service";
import { customerSms, siteUrl } from "../services/sms/customer-sms";
import { SmsService } from "../services/sms/sms.service";
import { CloudinaryService } from "../users/services/cloudinary.service";
import {
  DISPUTE_REPLY_HOURS,
  ORDER_DISPUTE_CATEGORIES,
  disputeReplyBy,
  disputeWindowEnds,
  isInDisputeWindow,
  isOrderDisputeCategory,
} from "./order-dispute-rules";
import { OPEN_REPORT_STATUSES, isOpenReport } from "./report-rules";

export interface CreateOrderDisputeInput {
  orderId: string;
  category: string;
  description: string;
}

type OrderRow = Pick<
  Order,
  "merchantId" | "sequence" | "status" | "completedAt" | "saleId"
> & { _id: Types.ObjectId };

type ReportLike = Pick<
  Report,
  | "orderId"
  | "merchantId"
  | "category"
  | "description"
  | "proofUrl"
  | "status"
  | "decision"
  | "resolutionNote"
  | "resolvedAt"
  | "closedAt"
  | "replyBy"
  | "reply"
  | "createdAt"
> & { _id: Types.ObjectId };

const EVIDENCE_FOLDER = "flare/report-evidence";

const toObjectId = (id: string, label: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw new BadRequestException(`Invalid ${label} ID`);
  }
  return new Types.ObjectId(id);
};

/** A dispute as the order screens show it, to the shop or the customer. */
export function toDisputeView(report: ReportLike) {
  return {
    id: String(report._id),
    category: report.category,
    reason:
      ORDER_DISPUTE_CATEGORIES[
        report.category as keyof typeof ORDER_DISPUTE_CATEGORIES
      ] ?? report.category,
    description: report.description,
    proofUrl: report.proofUrl,
    status: report.status,
    open: isOpenReport(report.status),
    replyBy: report.replyBy,
    reply: report.reply
      ? {
          note: report.reply.note,
          proofUrl: report.reply.proofUrl,
          at: report.reply.at,
        }
      : undefined,
    decision: report.decision,
    resolutionNote: report.resolutionNote,
    resolvedAt: report.resolvedAt,
    closedAt: report.closedAt,
    reportedAt: report.createdAt,
  };
}

export type OrderDisputeView = ReturnType<typeof toDisputeView>;

/**
 * Customer disputes on completed orders. They are reports with an order:
 * Firespot decides them in the admin report queue, and the shop can refund
 * or reply with proof within a day of the report.
 */
@Injectable()
export class OrderDisputesService {
  private readonly logger = new Logger(OrderDisputesService.name);

  constructor(
    @InjectModel(Report.name) private reportModel: Model<ReportDocument>,
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private cloudinaryService: CloudinaryService,
    private firebaseService: FirebaseService,
    private readonly smsService: SmsService,
  ) {}

  /** The order's latest dispute, open or settled, for the order screens. */
  async forOrder(orderId: Types.ObjectId): Promise<OrderDisputeView | null> {
    const report = await this.reportModel
      .findOne({ orderId })
      .sort({ createdAt: -1 })
      .select("-internalNotes -proofPublicId")
      .lean<ReportLike>()
      .exec();
    return report ? toDisputeView(report) : null;
  }

  /** Whether the customer may report the order now, and until when. */
  reportWindow(
    order: Pick<Order, "status" | "completedAt">,
    dispute: OrderDisputeView | null,
  ) {
    return {
      canReport: isInDisputeWindow(order) && !dispute?.open,
      reportUntil: disputeWindowEnds(order.completedAt) ?? undefined,
    };
  }

  async create(
    customerId: string,
    input: CreateOrderDisputeInput,
    fileBuffer?: Buffer,
  ) {
    if (!isOrderDisputeCategory(input.category)) {
      throw new BadRequestException("Choose what went wrong with the order.");
    }
    const order = await this.orderModel
      .findOne({
        _id: toObjectId(input.orderId, "order"),
        customerUserId: toObjectId(customerId, "customer"),
      })
      .lean<OrderRow>()
      .exec();
    if (!order) throw new NotFoundException("Order not found");
    this.assertCanReport(order);

    const open = await this.reportModel.exists({
      orderId: order._id,
      status: { $in: OPEN_REPORT_STATUSES },
    });
    if (open) {
      throw new ConflictException("You've already reported this order.");
    }

    const proof = await this.upload(fileBuffer);
    const now = new Date();
    const reason = ORDER_DISPUTE_CATEGORIES[input.category];
    const report = await this.reportModel.create({
      customerId: toObjectId(customerId, "customer"),
      merchantId: order.merchantId,
      orderId: order._id,
      saleId: order.saleId,
      category: input.category,
      description: input.description.trim(),
      proofUrl: proof?.url,
      proofPublicId: proof?.publicId,
      status: "pending",
      replyBy: disputeReplyBy(now),
    });

    await this.markOrder(order._id, true, {
      type: "dispute_opened",
      at: now,
      actor: { kind: "customer", id: customerId },
      note: reason,
    });
    await this.pushUser(
      order.merchantId,
      `Problem reported on order ${formatOrderNumber(order.sequence)}`,
      `${reason}. Refund or reply with proof within ${DISPUTE_REPLY_HOURS} hours.`,
      { type: "order_dispute", orderId: String(order._id) },
    );
    return report;
  }

  /** The shop answers an open dispute once, before its deadline. */
  async reply(
    merchantId: string,
    orderId: string,
    note: string,
    fileBuffer?: Buffer,
  ) {
    const report = await this.reportModel.findOne({
      orderId: toObjectId(orderId, "order"),
      merchantId: toObjectId(merchantId, "merchant"),
      status: { $in: OPEN_REPORT_STATUSES },
    });
    if (!report) {
      throw new NotFoundException("There's no open dispute on this order.");
    }
    if (report.reply) {
      throw new ConflictException("You've already replied to this dispute.");
    }
    if (report.replyBy && report.replyBy.getTime() <= Date.now()) {
      throw new BadRequestException("The time to reply has passed.");
    }

    const proof = await this.upload(fileBuffer);
    const at = new Date();
    report.reply = {
      note: note.trim(),
      proofUrl: proof?.url,
      proofPublicId: proof?.publicId,
      at,
    };
    await report.save();

    await this.orderModel
      .updateOne(
        { _id: report.orderId },
        {
          $push: {
            timeline: {
              type: "dispute_replied",
              at,
              actor: { kind: "seller", id: merchantId },
            },
          },
        },
      )
      .exec();
    return toDisputeView(report);
  }

  /**
   * After a report on an order is resolved or closed: clear the order's
   * disputed flag and put the outcome on its timeline.
   */
  async settle(report: ReportLike) {
    if (!report.orderId || isOpenReport(report.status)) return;
    const resolved = report.status === "resolved";
    await this.markOrder(report.orderId, false, {
      type: resolved ? "dispute_decided" : "dispute_closed",
      at: report.resolvedAt ?? report.closedAt ?? new Date(),
      actor: { kind: resolved ? "firespot" : "customer" },
      note: resolved ? report.decision : undefined,
    });
    if (resolved) {
      await this.pushUser(
        report.merchantId,
        "Dispute decided",
        report.decision === "customer"
          ? "Firespot ruled for the customer. Tap to see the decision."
          : "Firespot ruled in your favour. Tap to see the decision.",
        { type: "order_dispute", orderId: String(report.orderId) },
      );
      await this.tellCustomer(report);
    }
  }

  /** The ruling, by push and SMS, in the words of the resolved screen. */
  private async tellCustomer(report: ReportLike) {
    try {
      const [order, shop] = await Promise.all([
        this.orderModel
          .findById(report.orderId)
          .select("sequence customerUserId customerPhone")
          .lean<Pick<Order, "sequence" | "customerUserId" | "customerPhone">>()
          .exec(),
        this.userModel
          .findById(report.merchantId)
          .select("businessName")
          .lean<{ businessName?: string }>()
          .exec(),
      ]);
      if (!order) return;
      const shopName = shop?.businessName || "the shop";
      const title = `Dispute resolved on order ${formatOrderNumber(order.sequence)}`;
      const body =
        report.decision === "customer"
          ? `Firespot reviewed the evidence and ruled in your favour. ${shopName} has been asked to make it right.`
          : `Firespot reviewed the evidence from both sides and ruled in ${shopName}'s favour.`;
      const reportId = String(report._id);
      // Not awaited: the admin's save shouldn't wait on the SMS provider.
      void this.smsService
        .sendSms(
          order.customerPhone,
          customerSms([title, body], siteUrl(`/dispute?reportId=${reportId}`)),
        )
        .catch((error: Error) =>
          this.logger.warn(`Dispute SMS failed: ${error.message}`),
        );
      if (order.customerUserId) {
        await this.pushUser(order.customerUserId, title, body, {
          type: "report_updated",
          reportId,
          orderId: String(report.orderId),
        });
      }
    } catch (error) {
      // A failed message must never undo the decision itself.
      this.logger.warn(`Dispute message failed: ${(error as Error).message}`);
    }
  }

  private assertCanReport(order: OrderRow) {
    if (order.status !== "completed") {
      throw new BadRequestException(
        "You can report a problem once the order is completed.",
      );
    }
    if (!isInDisputeWindow(order)) {
      throw new BadRequestException(
        "The 48 hours to report a problem on this order have passed.",
      );
    }
  }

  private async upload(fileBuffer?: Buffer) {
    return fileBuffer
      ? this.cloudinaryService.uploadDocument(fileBuffer, EVIDENCE_FOLDER)
      : undefined;
  }

  private async markOrder(
    orderId: Types.ObjectId,
    disputed: boolean,
    entry: Record<string, unknown>,
  ) {
    await this.orderModel
      .updateOne(
        { _id: orderId },
        { $set: { disputed }, $push: { timeline: entry } },
      )
      .exec();
  }

  private async pushUser(
    userId: Types.ObjectId,
    title: string,
    body: string,
    data: Record<string, string>,
  ) {
    try {
      const user = await this.userModel
        .findById(userId)
        .select("fcmTokens")
        .lean<{ fcmTokens?: string[] }>()
        .exec();
      await this.firebaseService.sendPushNotification(
        user?.fcmTokens ?? [],
        title,
        body,
        data,
      );
    } catch (error) {
      // A failed push must never undo the dispute change itself.
      this.logger.warn(`Dispute push failed: ${(error as Error).message}`);
    }
  }
}
