import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, QueryFilter, Types } from "mongoose";
import {
  Booking,
  BookingDocument,
  TAKEN_STATES,
} from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { BookingDecisionsService } from "./booking-decisions.service";
import { BookingPlacesService } from "./booking-places.service";
import { BookingShopService } from "./booking-shop.service";
import { shopBookingView, type BookingShopSummary } from "./booking-view";
import type {
  DeclineBookingDto,
  ShopBookingTab,
  SuggestBookingTimeDto,
} from "./dto/shop-booking.dto";

const PAGE = 50;

/** States where the shop still has a time to check against its calendar. */
const ANSWERING: string[] = ["requested", "suggested"];

/** Which bookings each tab of the shop's list shows, and in what order. */
function tabQuery(
  tab: ShopBookingTab,
  now: Date,
): { filter: QueryFilter<BookingDocument>; sort: Record<string, 1 | -1> } {
  switch (tab) {
    case "requests":
      return {
        filter: { status: { $in: ["requested", "suggested"] } },
        sort: { requestedAt: -1 },
      };
    case "upcoming":
      return {
        filter: { status: "confirmed", endsAt: { $gt: now } },
        sort: { startsAt: 1 },
      };
    case "completed":
      return {
        filter: { status: "confirmed", endsAt: { $lte: now } },
        sort: { startsAt: -1 },
      };
    case "cancelled":
      return {
        filter: { status: { $in: ["declined", "unanswered"] } },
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

  async get(merchantId: string, id: string) {
    const booking = await this.load(merchantId, id);
    const [shop, bookings, clashes] = await Promise.all([
      this.summary(merchantId),
      this.pastBookings(booking),
      this.clashes(booking),
    ]);
    return shopBookingView(booking, shop, { bookings, clashes });
  }

  /** Other confirmed bookings this customer made with the shop. */
  private pastBookings(booking: BookingDocument): Promise<number> {
    return this.bookingModel
      .countDocuments({
        merchantId: booking.merchantId,
        customerUserId: booking.customerUserId,
        status: "confirmed",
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
      .select("businessName merchantSlug businessImageUrl mainAddress")
      .lean<{
        businessName?: string;
        merchantSlug?: string;
        businessImageUrl?: string;
        mainAddress?: { address?: string; city?: string; state?: string };
      }>()
      .exec();
    return {
      id: merchantId,
      name: merchant?.businessName,
      slug: merchant?.merchantSlug,
      imageUrl: merchant?.businessImageUrl,
      ...(await this.places.forShop(merchantId, merchant?.mainAddress)),
    };
  }
}
