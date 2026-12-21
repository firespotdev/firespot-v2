import { BookingQuotesService } from "./booking-quotes.service";
import type { SendQuoteDto } from "./dto/booking-quote.dto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, QueryFilter, Types } from "mongoose";
import {
  BOOKING_STATES,
  Booking,
  BookingDocument,
  TAKEN_STATES,
} from "../schemas/booking.schema";
import {
  MerchantCustomer,
  MerchantCustomerDocument,
} from "../schemas/merchant-customer.schema";
import { Refund, RefundDocument } from "../schemas/refund.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { BookingDecisionsService } from "./booking-decisions.service";
import {
  ANYONE_KEY,
  attendeeChoices,
  OWNER_KEY,
  staffForBooking,
  type StaffBusy,
} from "./booking-attendees";
import { BookingChangesService } from "./booking-changes.service";
import { depositRefundStatus } from "./booking-refund-status";
import { freeCancelHours } from "./booking-rules";
import { BookingBalanceService } from "./booking-balance.service";
import { BookingDayService } from "./booking-day.service";
import { BookingNotifier, type BookingMessage } from "./booking-notifier";
import { BookingOverrunService } from "./booking-overrun.service";
import { naira } from "../orders/order-payment.service";
import { siteUrl } from "../services/sms/customer-sms";
import { BookingPlacesService } from "./booking-places.service";
import { BookingShopService } from "./booking-shop.service";
import {
  formatBookingNumber,
  shopBookingView,
  type BookingShopSummary,
} from "./booking-view";
import type {
  AnswerTimeChangeDto,
  CancelBookingDto,
  ReassignBookingDto,
  RefundDepositDto,
  CheckInBookingDto,
  CollectBalanceDto,
  DeclineBookingDto,
  ShopBookingTab,
  SuggestBookingTimeDto,
} from "./dto/shop-booking.dto";

/** Everything past a hold: what the customer actually booked. */
const LISTED_STATES = BOOKING_STATES.filter(
  (state) => state !== "held" && state !== "expired",
);

const PAGE = 50;

/** States where the shop still has a time to check against its calendar. */
const ANSWERING: string[] = ["requested", "suggested"];
const DAY_MS = 24 * 60 * 60_000;

/** Which bookings each tab of the shop's list shows, and in what order. */
function tabQuery(
  tab: ShopBookingTab,
  now: Date,
): { filter: QueryFilter<BookingDocument>; sort: Record<string, 1 | -1> } {
  switch (tab) {
    case "requests":
      return {
        filter: {
          status: { $in: ["requested", "suggested", "asked", "quoted"] },
        },
        sort: { requestedAt: -1 },
      };
    case "upcoming":
      // Checked-in visits stay here until they're done, even if they run over.
      return {
        filter: {
          $or: [
            { status: "confirmed", endsAt: { $gt: now } },
            { status: "in_progress" },
          ],
        },
        sort: { startsAt: 1 },
      };
    case "completed":
      return {
        filter: {
          $or: [
            { status: { $in: ["done", "no_show"] } },
            { status: "confirmed", endsAt: { $lte: now } },
          ],
        },
        sort: { startsAt: -1 },
      };
    case "cancelled":
      return {
        filter: { status: { $in: ["declined", "unanswered", "cancelled"] } },
        sort: { closedAt: -1 },
      };
  }
}

const TABS: ShopBookingTab[] = [
  "requests",
  "upcoming",
  "completed",
  "cancelled",
];

/** The shop's side of bookings: its list, one booking, and its answers. */
@Injectable()
export class ShopBookingsService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly shops: BookingShopService,
    private readonly decisions: BookingDecisionsService,
    private readonly places: BookingPlacesService,
    private readonly day: BookingDayService,
    private readonly balance: BookingBalanceService,
    private readonly notifier: BookingNotifier,
    private readonly changes: BookingChangesService,
    @InjectModel(Refund.name)
    private readonly refundModel: Model<RefundDocument>,
    @InjectModel(MerchantCustomer.name)
    private readonly customerModel: Model<MerchantCustomerDocument>,
    private readonly quotes: BookingQuotesService,
    private readonly overrun: BookingOverrunService,
  ) {}

  async list(merchantId: string, tab: ShopBookingTab, now = new Date()) {
    const shop = await this.summary(merchantId);
    const merchant = new Types.ObjectId(merchantId);
    const { filter, sort } = tabQuery(tab, now);
    const [bookings, counts] = await Promise.all([
      this.bookingModel
        .find({ merchantId: merchant, ...filter })
        .sort(sort)
        .limit(PAGE)
        .exec(),
      Promise.all(
        TABS.map((name) =>
          this.bookingModel
            .countDocuments({
              merchantId: merchant,
              ...tabQuery(name, now).filter,
            })
            .exec(),
        ),
      ),
    ]);
    return {
      bookings: bookings.map((booking) => shopBookingView(booking, shop)),
      counts: Object.fromEntries(TABS.map((name, i) => [name, counts[i]])),
    };
  }

  /** Customers / Details / Bookings: every booking this customer made here. */
  async forCustomer(merchantId: string, recordId: string) {
    if (!Types.ObjectId.isValid(recordId)) {
      throw new NotFoundException("Customer not found");
    }
    const merchant = new Types.ObjectId(merchantId);
    const record = await this.customerModel
      .findOne({ _id: new Types.ObjectId(recordId), merchantId: merchant })
      .select("userId")
      .lean<{ _id: Types.ObjectId; userId?: Types.ObjectId }>()
      .exec();
    if (!record) throw new NotFoundException("Customer not found");
    // Bookings belong to a Firespot account; a contact without one has none.
    if (!record.userId) return { bookings: [] };
    const [shop, bookings] = await Promise.all([
      this.summary(merchantId),
      this.bookingModel
        .find({
          merchantId: merchant,
          customerUserId: record.userId,
          status: { $in: LISTED_STATES },
        })
        .sort({ startsAt: -1 })
        .limit(PAGE)
        .exec(),
    ]);
    return {
      bookings: bookings.map((booking) => shopBookingView(booking, shop)),
    };
  }

  async get(merchantId: string, id: string) {
    const booking = await this.load(merchantId, id);
    const [
      shop,
      bookings,
      noShows,
      clashes,
      attendees,
      assignees,
      refundStatus,
      record,
    ] = await Promise.all([
      this.summary(merchantId),
      this.pastBookings(booking),
      this.noShows(booking),
      this.clashes(booking),
      this.attendees(merchantId, booking),
      this.assignees(merchantId, booking),
      depositRefundStatus(this.refundModel, booking),
      this.customerModel
        .findOne({
          merchantId: booking.merchantId,
          userId: booking.customerUserId,
        })
        .select("_id")
        .lean<{ _id: Types.ObjectId }>()
        .exec(),
    ]);
    const view = shopBookingView(booking, shop, {
      bookings,
      noShows,
      clashes,
      refundStatus,
    });
    return {
      ...view,
      /** The shop's record of this customer, for View customer. */
      customer: {
        ...view.customer,
        recordId: record ? String(record._id) : null,
      },
      /** Who can attend, offered at check-in when nobody is assigned. */
      attendees,
      /** "Who's doing this?": people free for the booking's time. */
      assignees,
    };
  }

  async checkIn(merchantId: string, id: string, dto: CheckInBookingDto) {
    const booking = await this.load(merchantId, id);
    const attendee = await this.attendee(merchantId, dto.attendeeKey);
    const proof = dto.withoutPin
      ? ("no_pin" as const)
      : { token: dto.token, pin: dto.pin };
    const checked = await this.day.checkIn(booking._id, proof, { attendee });
    return this.changed(merchantId, checked);
  }

  async extend(merchantId: string, id: string) {
    const booking = await this.load(merchantId, id);
    const extended = await this.day.extend(booking._id);
    // Not awaited: it never throws, and the shop is mid-visit.
    void this.overrun.tellNext(extended);
    return this.changed(merchantId, extended);
  }

  /** Asks the customer for the balance, or part of it. */
  async collect(merchantId: string, id: string, dto: CollectBalanceDto) {
    const booking = await this.load(merchantId, id);
    const asked = await this.balance.request(booking._id, dto.amount);
    // Reopening Collect for the same amount doesn't text the customer again.
    if (booking.balanceRequest?.amount === dto.amount) {
      return this.changed(merchantId, asked);
    }
    const name = await this.shopName(merchantId);
    const number = formatBookingNumber(booking.sequence) ?? "";
    return this.changed(merchantId, asked, {
      customer: [
        `Pay ${name} ${naira(dto.amount)}`,
        `It's the balance for booking ${number}.`,
      ],
      customerLink: siteUrl(
        `/activity/bookings/${String(booking._id)}/balance`,
      ),
    });
  }

  /** The customer paid the amount asked in cash. */
  async recordCash(merchantId: string, id: string) {
    const booking = await this.load(merchantId, id);
    const paid = await this.balance.recordCash(booking._id);
    return this.changed(merchantId, paid);
  }

  async noShow(merchantId: string, id: string) {
    const booking = await this.load(merchantId, id);
    const marked = await this.day.markNoShow(booking._id);
    const name = await this.shopName(merchantId);
    const kept = booking.depositPaidAt && booking.deposit > 0;
    return this.changed(merchantId, marked, {
      customer: [
        `Booking ${formatBookingNumber(booking.sequence) ?? ""} was marked as a no-show`,
        kept
          ? `${name} keeps your ${naira(booking.deposit)} deposit.`
          : `${name} says you didn't arrive.`,
      ],
    });
  }

  private async shopName(merchantId: string): Promise<string> {
    const shop = await this.userModel
      .findById(merchantId)
      .select("businessName")
      .lean<{ businessName?: string }>()
      .exec();
    return shop?.businessName?.trim() || "The shop";
  }

  /** Tells open screens, then returns the shop's view of the booking. */
  private async changed(
    merchantId: string,
    booking: BookingDocument,
    news?: { customer: BookingMessage; customerLink?: string },
  ) {
    await this.notifier.bookingChanged(booking, news);
    return shopBookingView(booking, await this.summary(merchantId));
  }

  /** The person picked at check-in: someone who takes bookings, or the owner. */
  private async attendee(
    merchantId: string,
    key?: string,
  ): Promise<{ key: string; name: string } | undefined> {
    if (!key) return undefined;
    const shop = await this.shops.load(merchantId).catch((): null => null);
    if (key === OWNER_KEY) {
      const first = shop?.merchant.fullName?.trim().split(/\s+/)[0];
      return { key: OWNER_KEY, name: first || "Owner" };
    }
    const person = shop?.staff.find((candidate) => candidate.key === key);
    if (!person) {
      throw new BadRequestException("That person isn't taking bookings");
    }
    return { key: person.key, name: person.name };
  }

  /** Who can attend a confirmed booking nobody was assigned to, and when they're free. */
  private async attendees(merchantId: string, booking: BookingDocument) {
    if (booking.status !== "confirmed" || booking.staffKey) return null;
    const shop = await this.shops.load(merchantId).catch((): null => null);
    if (!shop?.staff.length) return null;
    const now = new Date();
    const busy = await this.bookingModel
      .find({
        merchantId: booking.merchantId,
        _id: { $ne: booking._id },
        status: { $in: TAKEN_STATES },
        staffKey: { $in: shop.staff.map((person) => person.key) },
        blockEndsAt: { $gt: now },
        startsAt: { $lt: new Date(now.getTime() + DAY_MS) },
      })
      .select("staffKey startsAt blockEndsAt")
      .lean<StaffBusy[]>()
      .exec();
    return attendeeChoices(shop.staff, busy, now, shop.timeZone);
  }

  /** People who take bookings, and whether they're free for this one. */
  private async assignees(merchantId: string, booking: BookingDocument) {
    if (!["requested", "confirmed", "suggested"].includes(booking.status)) {
      return null;
    }
    const shop = await this.shops.load(merchantId).catch((): null => null);
    if (!shop?.staff.length) return null;
    const busy = await this.bookingModel
      .find({
        merchantId: booking.merchantId,
        _id: { $ne: booking._id },
        status: { $in: TAKEN_STATES },
        staffKey: { $in: shop.staff.map((person) => person.key) },
        startsAt: { $lt: booking.blockEndsAt ?? booking.endsAt },
        blockEndsAt: { $gt: booking.startsAt },
      })
      .select("staffKey startsAt blockEndsAt")
      .lean<StaffBusy[]>()
      .exec();
    return staffForBooking(shop.staff, busy, booking, shop.timeZone);
  }

  /** Other confirmed bookings this customer made with the shop. */
  private pastBookings(booking: BookingDocument): Promise<number> {
    return this.bookingModel
      .countDocuments({
        merchantId: booking.merchantId,
        customerUserId: booking.customerUserId,
        status: { $in: ["confirmed", "in_progress", "done"] },
        _id: { $ne: booking._id },
      })
      .exec();
  }

  /** Other bookings here this customer didn't show up for. */
  private noShows(booking: BookingDocument): Promise<number> {
    return this.bookingModel
      .countDocuments({
        merchantId: booking.merchantId,
        customerUserId: booking.customerUserId,
        status: "no_show",
        _id: { $ne: booking._id },
      })
      .exec();
  }

  /** Other bookings at the same time, while the shop still has to answer. */
  private async clashes(booking: BookingDocument): Promise<number | null> {
    if (!ANSWERING.includes(booking.status)) return null;
    return this.bookingModel
      .countDocuments({
        merchantId: booking.merchantId,
        _id: { $ne: booking._id },
        status: { $in: TAKEN_STATES },
        startsAt: { $lt: booking.blockEndsAt },
        blockEndsAt: { $gt: booking.startsAt },
      })
      .exec();
  }

  /** Quotes / Send quote: the price for a quote-first request. */
  async quote(merchantId: string, id: string, dto: SendQuoteDto) {
    await this.quotes.send(merchantId, id, dto);
    return this.get(merchantId, id);
  }

  async accept(merchantId: string, id: string) {
    const booking = await this.load(merchantId, id);
    const accepted = await this.decisions.accept(booking);
    return shopBookingView(accepted, await this.summary(merchantId));
  }

  async decline(merchantId: string, id: string, dto: DeclineBookingDto) {
    const booking = await this.load(merchantId, id);
    const declined = await this.decisions.decline(
      booking,
      dto.reason,
      dto.note?.trim() || undefined,
    );
    return shopBookingView(declined, await this.summary(merchantId));
  }

  async suggest(merchantId: string, id: string, dto: SuggestBookingTimeDto) {
    const booking = await this.load(merchantId, id);
    const suggested = await this.decisions.suggest(
      booking,
      new Date(dto.startsAt),
    );
    return shopBookingView(suggested, await this.summary(merchantId));
  }

  /** The shop calls off a confirmed booking; the deposit goes back. */
  async cancel(merchantId: string, id: string, dto: CancelBookingDto) {
    const booking = await this.load(merchantId, id);
    await this.changes.shopCancel(booking, dto.reason);
    return this.get(merchantId, id);
  }

  /** Gives back all or part of a deposit kept after a late cancel or no-show. */
  async refundDeposit(merchantId: string, id: string, dto: RefundDepositDto) {
    const booking = await this.load(merchantId, id);
    await this.changes.refundKept(booking, dto.amount);
    return this.get(merchantId, id);
  }

  /** Takes or turns down the new time the customer asked for. */
  async answerTimeChange(
    merchantId: string,
    id: string,
    dto: AnswerTimeChangeDto,
  ) {
    const booking = await this.load(merchantId, id);
    await this.changes.answerTimeChange(booking, dto.accept);
    return this.get(merchantId, id);
  }

  /** Changes who attends: someone free then, the owner, or anyone free. */
  async reassign(merchantId: string, id: string, dto: ReassignBookingDto) {
    const booking = await this.load(merchantId, id);
    const person =
      dto.attendeeKey === ANYONE_KEY
        ? null
        : ((await this.attendee(merchantId, dto.attendeeKey)) ?? null);
    const moved = await this.changes.reassign(booking, person);
    await this.notifier.bookingChanged(moved);
    return this.get(merchantId, id);
  }

  /** Free start times for a new time, leaving this booking's own time out. */
  async slots(merchantId: string, id: string, date: string) {
    const booking = await this.load(merchantId, id);
    return this.shops.bookingSlots(booking, date);
  }

  private async load(merchantId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException("Booking not found");
    }
    const booking = await this.bookingModel
      .findOne({
        _id: new Types.ObjectId(id),
        merchantId: new Types.ObjectId(merchantId),
        sequence: { $exists: true },
      })
      .exec();
    if (!booking) throw new NotFoundException("Booking not found");
    return booking;
  }

  private async summary(merchantId: string): Promise<BookingShopSummary> {
    const merchant = await this.userModel
      .findById(merchantId)
      .select(
        "businessName merchantSlug businessImageUrl mainAddress activeHoursSetup.appointmentAndReservation",
      )
      .lean<{
        businessName?: string;
        merchantSlug?: string;
        businessImageUrl?: string;
        mainAddress?: { address?: string; city?: string; state?: string };
        activeHoursSetup?: {
          appointmentAndReservation?: {
            freeCancellations?: boolean;
            freeCancellationHours?: number;
          };
        };
      }>()
      .exec();
    return {
      id: merchantId,
      name: merchant?.businessName,
      slug: merchant?.merchantSlug,
      imageUrl: merchant?.businessImageUrl,
      freeCancelHours: freeCancelHours(
        merchant?.activeHoursSetup?.appointmentAndReservation,
      ),
      ...(await this.places.forShop(merchantId, merchant?.mainAddress)),
    };
  }
}
