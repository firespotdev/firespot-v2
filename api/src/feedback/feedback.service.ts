import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Feedback, FeedbackDocument } from "../schemas/feedback.schema";
import { Sale, SaleDocument } from "../schemas/sale.schema";
import { QRKit, QRKitDocument } from "../schemas/qrkit.schema";
import { Booking, BookingDocument } from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { getEffectiveTier } from "../merchant-plans/constants/plans";
import { CreateFeedbackDto } from "./dto/create-feedback.dto";

const FEEDBACK_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

type Eligibility =
  | { eligible: false; reason: "not_eligible" | "submitted" | "disabled" }
  | {
      eligible: true;
      sale: SaleDocument;
      qrKit: QRKitDocument | null;
      merchant: UserDocument;
    };

const NOT_ELIGIBLE: Eligibility = { eligible: false, reason: "not_eligible" };

const withinFeedbackWindow = (sale: {
  recordedAt?: Date;
  createdAt?: Date;
}) => {
  const at = sale.recordedAt || sale.createdAt;
  return Boolean(
    at && Date.now() - new Date(at).getTime() < FEEDBACK_WINDOW_MS,
  );
};

@Injectable()
export class FeedbackService {
  constructor(
    @InjectModel(Feedback.name)
    private readonly feedbackModel: Model<FeedbackDocument>,
    @InjectModel(Sale.name) private readonly saleModel: Model<SaleDocument>,
    @InjectModel(QRKit.name) private readonly qrKitModel: Model<QRKitDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
  ) {}

  private hasFeedbackAccess(user: UserDocument) {
    const tier = getEffectiveTier(user);
    return tier === "PRO" || tier === "PROMAX";
  }

  private async resolveEligibility(
    saleId: string,
    serialNumber: string | undefined,
    customerFingerprint?: string,
    customerUserId?: string,
  ): Promise<Eligibility> {
    if (
      !Types.ObjectId.isValid(saleId) ||
      (!customerFingerprint && !customerUserId)
    ) {
      return NOT_ELIGIBLE;
    }
    return serialNumber?.trim()
      ? this.kitEligibility(
          saleId,
          serialNumber,
          customerFingerprint,
          customerUserId,
        )
      : this.orderEligibility(saleId, customerUserId);
  }

  /** A QR kit payment: the kit must collect feedback. */
  private async kitEligibility(
    saleId: string,
    serialNumber: string,
    customerFingerprint?: string,
    customerUserId?: string,
  ): Promise<Eligibility> {
    const normalizedSerial = serialNumber.trim().toUpperCase();
    const sale = await this.saleModel.findOne({
      _id: new Types.ObjectId(saleId),
      serialNumber: normalizedSerial,
      status: "CONFIRMED",
      isPaidInFull: { $ne: false },
    });

    const matchesAuthenticatedCustomer = Boolean(
      customerUserId &&
      sale?.customerUserId &&
      String(sale.customerUserId) === customerUserId,
    );
    const matchesFingerprint = Boolean(
      customerFingerprint &&
      sale?.customerFingerprint &&
      sale.customerFingerprint === customerFingerprint,
    );
    if (
      !sale ||
      !withinFeedbackWindow(sale) ||
      (!matchesAuthenticatedCustomer && !matchesFingerprint)
    ) {
      return NOT_ELIGIBLE;
    }

    const [qrKit, merchant, existing] = await Promise.all([
      this.qrKitModel.findOne({
        serialNumber: normalizedSerial,
        merchantId: sale.merchantId,
        activationStatus: "activated",
      }),
      this.userModel.findById(sale.merchantId),
      this.feedbackModel.findOne({ saleId: sale._id }).select("_id"),
    ]);

    if (existing) {
      return { eligible: false as const, reason: "submitted" as const };
    }

    if (
      !qrKit?.collectFeedback ||
      !merchant ||
      !this.hasFeedbackAccess(merchant)
    ) {
      return { eligible: false as const, reason: "disabled" as const };
    }

    return { eligible: true as const, sale, qrKit, merchant };
  }

  /**
   * A finished order: only the signed-in customer who placed it can rate it,
   * and there is no QR kit to check.
   */
  private async orderEligibility(
    saleId: string,
    customerUserId?: string,
  ): Promise<Eligibility> {
    if (!customerUserId) return NOT_ELIGIBLE;
    const sale = await this.saleModel.findOne({
      _id: new Types.ObjectId(saleId),
      $or: [
        { orderId: { $exists: true } },
        { bookingId: { $exists: true } },
        { bookingBalanceOf: { $exists: true } },
      ],
      status: "CONFIRMED",
    });
    if (!sale || String(sale.customerUserId) !== customerUserId) {
      return NOT_ELIGIBLE;
    }
    const bookingId = sale.bookingId ?? sale.bookingBalanceOf;
    const rated = bookingId
      ? await this.bookingSales(bookingId, customerUserId)
      : withinFeedbackWindow(sale)
        ? [sale._id]
        : null;
    if (!rated) return NOT_ELIGIBLE;

    const [merchant, existing] = await Promise.all([
      this.userModel.findById(sale.merchantId),
      this.feedbackModel
        .findOne(
          rated.length === 1
            ? { saleId: rated[0] }
            : { saleId: { $in: rated } },
        )
        .select("_id"),
    ]);
    if (existing) {
      return { eligible: false as const, reason: "submitted" as const };
    }
    if (!merchant || !this.hasFeedbackAccess(merchant)) {
      return { eligible: false as const, reason: "disabled" as const };
    }
    return { eligible: true as const, sale, qrKit: null, merchant };
  }

  /**
   * A booking is rated once, after the visit is done, timed from the visit
   * rather than the deposit. Returns the booking's sales, or null when it
   * can't be rated.
   */
  private async bookingSales(
    bookingId: Types.ObjectId,
    customerUserId: string,
  ): Promise<Types.ObjectId[] | null> {
    const booking = await this.bookingModel
      .findById(bookingId)
      .lean<{
        customerUserId?: Types.ObjectId;
        status?: string;
        doneAt?: Date;
        saleId?: Types.ObjectId;
        balancePayments?: Array<{ saleId?: Types.ObjectId }>;
      }>()
      .exec();
    if (
      booking?.status !== "done" ||
      String(booking.customerUserId) !== customerUserId ||
      !withinFeedbackWindow({ recordedAt: booking.doneAt })
    ) {
      return null;
    }
    return [
      booking.saleId,
      ...(booking.balancePayments ?? []).map((payment) => payment.saleId),
    ].filter((id): id is Types.ObjectId => Boolean(id));
  }

  async getEligibility(
    saleId: string,
    serialNumber: string | undefined,
    customerFingerprint?: string,
    customerUserId?: string,
  ) {
    const result = await this.resolveEligibility(
      saleId,
      serialNumber,
      customerFingerprint,
      customerUserId,
    );

    return {
      eligible: result.eligible,
      reason: result.eligible === false ? result.reason : null,
    };
  }

  async create(
    dto: CreateFeedbackDto,
    customerFingerprint?: string,
    customerUserId?: string,
  ) {
    const eligibility = await this.resolveEligibility(
      dto.saleId,
      dto.serialNumber,
      customerFingerprint,
      customerUserId,
    );

    if (eligibility.eligible === false) {
      if (eligibility.reason === "submitted") {
        throw new BadRequestException("Feedback has already been submitted");
      }
      throw new ForbiddenException(
        "Feedback is not available for this payment",
      );
    }

    const { sale, qrKit, merchant } = eligibility;
    const comment = dto.comment.trim();
    if (!comment) {
      throw new BadRequestException("Feedback comment is required");
    }
    let customerName =
      sale.customerName?.trim() ||
      (sale.customerType === "Repeat" ? "Repeat customer" : "New customer");
    let customerPhotoUrl: string | undefined;

    if (sale.customerUserId) {
      const customer = await this.userModel
        .findById(sale.customerUserId)
        .select("fullName profilePhotoUrl");
      if (customer) {
        customerName = customer.fullName || customerName;
        customerPhotoUrl = customer.profilePhotoUrl;
      }
    }

    try {
      const feedback = await this.feedbackModel.create({
        merchantId: merchant._id,
        qrKitId: qrKit?._id,
        saleId: sale._id,
        customerUserId: sale.customerUserId,
        customerFingerprint:
          sale.customerFingerprint ||
          customerFingerprint ||
          `user:${customerUserId}`,
        customerName,
        customerPhotoUrl,
        rating: dto.rating,
        comment,
      });
      return { id: feedback._id, submitted: true };
    } catch (error: unknown) {
      if ((error as { code?: number }).code === 11000) {
        throw new BadRequestException("Feedback has already been submitted");
      }
      throw error;
    }
  }

  async listForMerchant(userId: string, page = 1, limit = 20) {
    const merchant = await this.userModel.findById(userId);
    if (!merchant) throw new NotFoundException("Merchant not found");
    if (!this.hasFeedbackAccess(merchant)) {
      throw new ForbiddenException("Feedback is available on PRO and PRO MAX");
    }

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const merchantId = new Types.ObjectId(userId);

    const [data, total, summary] = await Promise.all([
      this.feedbackModel
        .find({ merchantId })
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),
      this.feedbackModel.countDocuments({ merchantId }),
      this.feedbackModel.aggregate<{ averageRating: number }>([
        { $match: { merchantId } },
        { $group: { _id: null, averageRating: { $avg: "$rating" } } },
      ]),
    ]);

    return {
      data: data.map((feedback) => ({
        _id: feedback._id,
        saleId: feedback.saleId,
        qrKitId: feedback.qrKitId,
        customerName: feedback.customerName,
        customerPhotoUrl: feedback.customerPhotoUrl,
        rating: feedback.rating,
        comment: feedback.comment,
        createdAt: feedback.createdAt,
      })),
      summary: {
        count: total,
        averageRating: summary[0]?.averageRating || 0,
      },
      meta: {
        page: safePage,
        lastPage: Math.ceil(total / safeLimit) || 1,
        total,
      },
    };
  }
}
