import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  getCollectEligibility,
  getEffectiveTier,
  PLAN_STATE_PROJECTION,
} from "../merchant-plans/constants/plans";
import { getMerchantPaystackChannels } from "../payments/paystack-collection-channels";
import {
  Booking,
  BookingDocument,
  TAKEN_STATES,
} from "../schemas/booking.schema";
import {
  BookingBlock,
  BookingBlockDocument,
} from "../schemas/booking-block.schema";
import { ProductCategory } from "../schemas/product-category.schema";
import {
  BOOKING_STATUSES,
  Product,
  ProductDocument,
} from "../schemas/product.schema";
import { User, UserDocument } from "../schemas/user.schema";
import {
  addDays,
  bookingLength,
  nextOpenSlot,
  openSlots,
  staffKey,
  zonedDate,
  type BusyBlock,
  type SlotQuery,
} from "./booking-rules";

/** How far ahead customers can book. */
export const BOOKING_HORIZON_DAYS = 60;
/** How far ahead "next free" looks for each person. */
const NEXT_FREE_DAYS = 14;
const DAY_MS = 24 * 60 * 60_000;
const DEFAULT_TIME_ZONE = "Africa/Lagos";

/** Services customers see: bookable ones and ones priced by quote. */
const LISTED: ServiceBookingStatus[] = ["BOOKABLE", "QUOTE_FIRST"];

type ServiceBookingStatus = (typeof BOOKING_STATUSES)[number];

const NOT_TAKING = "This shop isn't taking bookings right now";

export interface StaffChoice {
  key: string;
  name: string;
  role?: string;
}

export interface ServiceRow {
  _id: Types.ObjectId;
  name: string;
  description?: string;
  imageUrl?: string;
  price: number;
  compareAtPrice?: number | null;
  categoryId?: Types.ObjectId;
  durationMinutes: number;
  gapMinutes?: number;
  depositAmount?: number | null;
  bookingStatus?: ServiceBookingStatus;
}

type Setup = NonNullable<
  NonNullable<UserDocument["activeHoursSetup"]>["appointmentAndReservation"]
>;

/** Everything about a shop that decides what can be booked and when. */
export interface BookingShop {
  merchant: UserDocument;
  setup: Setup;
  timeZone: string;
  capacity: number;
  /** People the customer can pick. Empty when the shop picks for them. */
  staff: StaffChoice[];
  canPayOnline: boolean;
}

const SERVICE_FIELDS =
  "name description imageUrl price compareAtPrice categoryId durationMinutes gapMinutes depositAmount bookingStatus";

/** A shop's bookable services, people and open times. */
@Injectable()
export class BookingShopService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    @InjectModel(ProductCategory.name)
    private readonly categoryModel: Model<ProductCategory>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(BookingBlock.name)
    private readonly blockModel: Model<BookingBlockDocument>,
  ) {}

  /** The shop's booking setup, or an error when it doesn't take bookings. */
  async load(merchantId: string): Promise<BookingShop> {
    if (!Types.ObjectId.isValid(merchantId)) {
      throw new NotFoundException("Shop not found");
    }
    const merchant = await this.userModel
      .findById(merchantId)
      .select(
        `${PLAN_STATE_PROJECTION} businessName fullName merchantSlug businessImageUrl paystackSubaccountCode paystackCollectionEnabled paystackCollectionChannels activeHoursSetup employeeSetup mainAddress`,
      )
      .exec();
    if (!merchant) throw new NotFoundException("Shop not found");
    const tier = getEffectiveTier(merchant as never);
    const setup = merchant.activeHoursSetup?.appointmentAndReservation;
    if (
      (tier !== "PRO" && tier !== "PROMAX") ||
      setup?.bookingType !== "APPOINTMENT" ||
      !setup.attendanceMode
    ) {
      throw new NotFoundException(NOT_TAKING);
    }
    const picksStaff =
      tier === "PROMAX" && setup.attendanceMode === "CUSTOMER_PICKS";
    const staff = picksStaff
      ? (merchant.employeeSetup?.staff ?? [])
          .filter((person) => person.takesBookings)
          .map((person) => ({
            key: staffKey(person.phoneNumber),
            name: person.name,
            role: person.role,
          }))
      : [];
    return {
      merchant,
      setup,
      timeZone:
        merchant.activeHoursSetup?.openingHours?.timezone || DEFAULT_TIME_ZONE,
      capacity: Math.max(1, setup.capacity?.customersAtOnce ?? 1),
      staff,
      canPayOnline:
        Boolean(merchant.paystackSubaccountCode) &&
        getCollectEligibility(merchant as never).canCollect,
    };
  }

  /** What a customer sees on the shop's Services tab. */
  async catalogue(merchantId: string) {
    const shop = await this.load(merchantId).catch((): null => null);
    if (!shop) return { takesBookings: false, services: [], categories: [] };
    const services = await this.bookable(merchantId, undefined, LISTED);
    const categoryIds = [
      ...new Set(
        services.flatMap((service) =>
          service.categoryId ? [String(service.categoryId)] : [],
        ),
      ),
    ];
    const categories = await this.categoryModel
      .find({
        _id: { $in: categoryIds.map((id) => new Types.ObjectId(id)) },
        kind: "SERVICE",
      })
      .select("name sortOrder")
      .sort({ sortOrder: 1, name: 1 })
      .lean<Array<{ _id: Types.ObjectId; name: string }>>()
      .exec();
    return {
      takesBookings: services.length > 0,
      canPickStaff: shop.staff.length > 0,
      deposit: shop.setup.deposit,
      categories: categories.map((category) => ({
        id: String(category._id),
        name: category.name,
      })),
      services: services.map((service) => serviceView(service)),
    };
  }

  /** One service, for its details page. */
  async service(merchantId: string, serviceId: string) {
    const [service] = Types.ObjectId.isValid(serviceId)
      ? await this.bookable(merchantId, [serviceId], LISTED)
      : [];
    if (!service) throw new NotFoundException("Service not found");
    return serviceView(service);
  }

  /** The picked services, in the order picked, if all can still be booked. */
  async pick(
    merchantId: string,
    serviceIds: string[],
    options: { quote?: boolean } = {},
  ): Promise<ServiceRow[]> {
    const ids = [...new Set(serviceIds)];
    const found = await this.bookable(
      merchantId,
      ids,
      options.quote ? ["QUOTE_FIRST"] : ["BOOKABLE"],
    );
    const byId = new Map(
      found.map((service) => [String(service._id), service]),
    );
    const picked = ids.map((id) => byId.get(id));
    if (picked.some((service) => !service)) {
      throw new BadRequestException(
        "Some of these services can't be booked right now",
      );
    }
    return picked;
  }

  /** The person a customer picked, if this shop lets them pick. */
  person(shop: BookingShop, key?: string): StaffChoice | null {
    if (!key) return null;
    const person = shop.staff.find((candidate) => candidate.key === key);
    if (!person) {
      throw new BadRequestException("That person isn't taking bookings");
    }
    return person;
  }

  /** Open start times on a date. */
  /** Free start times for one booking's services, leaving its own time out. */
  async bookingSlots(booking: BookingDocument, date: string) {
    const shop = await this.load(String(booking.merchantId));
    const services = booking.services.map((service) => ({
      _id: service.productId,
      name: service.name,
      price: service.price,
      durationMinutes: service.durationMinutes,
      gapMinutes: service.gapMinutes,
    }));
    const person = booking.staffKey
      ? { key: booking.staffKey, name: booking.staffName ?? "" }
      : null;
    const slots = await this.slots(shop, services, date, person, booking._id);
    return { date, timeZone: shop.timeZone, slots };
  }

  async slots(
    shop: BookingShop,
    services: ServiceRow[],
    date: string,
    person: StaffChoice | null,
    exceptBookingId?: Types.ObjectId,
  ): Promise<Date[]> {
    const today = zonedDate(new Date(), shop.timeZone);
    if (date < today || date > addDays(today, BOOKING_HORIZON_DAYS)) return [];
    const query = await this.query(shop, services, date, person, 2, {
      exceptBookingId,
    });
    return openSlots(query);
  }

  /** When "anyone" and each person can next take these services. */
  async people(shop: BookingShop, services: ServiceRow[]) {
    const today = zonedDate(new Date(), shop.timeZone);
    const base = await this.query(
      shop,
      services,
      today,
      null,
      NEXT_FREE_DAYS + 1,
    );
    return {
      anyone: nextOpenSlot(base, NEXT_FREE_DAYS),
      staff: shop.staff.map((person) => ({
        ...person,
        nextFree: nextOpenSlot(
          { ...base, staffKey: person.key },
          NEXT_FREE_DAYS,
        ),
      })),
    };
  }

  /**
   * Fails unless the start time is open, counting only bookings made before
   * `asOf` when given, so two customers racing for a slot can't both win.
   */
  async assertOpen(
    shop: BookingShop,
    services: ServiceRow[],
    startsAt: Date,
    person: StaffChoice | null,
    options: { exceptBookingId?: Types.ObjectId; asOf?: Date } = {},
  ) {
    const date = zonedDate(startsAt, shop.timeZone);
    const query = await this.query(shop, services, date, person, 2, options);
    const open = openSlots({
      ...query,
      now: options.asOf ? new Date(0) : query.now,
    }).some((slot) => slot.getTime() === startsAt.getTime());
    if (!open) throw new ConflictException("That time was just taken");
  }

  private async query(
    shop: BookingShop,
    services: ServiceRow[],
    date: string,
    person: StaffChoice | null,
    days: number,
    options: { exceptBookingId?: Types.ObjectId; asOf?: Date } = {},
  ): Promise<SlotQuery> {
    const from = new Date(new Date(`${date}T00:00:00Z`).getTime() - DAY_MS);
    const to = new Date(from.getTime() + (days + 1) * DAY_MS);
    const busy = await this.busy(String(shop.merchant._id), from, to, options);
    return {
      date,
      days: shop.setup.bookableHours?.days ?? [],
      timeZone: shop.timeZone,
      ...bookingLength(
        services.map((service) => ({
          durationMinutes: service.durationMinutes,
          gapMinutes: service.gapMinutes,
        })),
      ),
      capacity: shop.capacity,
      staffKey: person?.key,
      busy,
      now: new Date(),
    };
  }

  private async busy(
    merchantId: string,
    from: Date,
    to: Date,
    options: { exceptBookingId?: Types.ObjectId; asOf?: Date },
  ): Promise<BusyBlock[]> {
    const merchant = new Types.ObjectId(merchantId);
    const blocked = this.blockModel
      .find({
        merchantId: merchant,
        startsAt: { $lt: to },
        endsAt: { $gt: from },
      })
      .select("startsAt endsAt")
      .lean<Array<{ startsAt: Date; endsAt: Date }>>()
      .exec();
    const rows = await this.bookingModel
      .find({
        merchantId: merchant,
        startsAt: { $lt: to },
        blockEndsAt: { $gt: from },
        $or: [
          { status: { $in: TAKEN_STATES } },
          { status: "held", holdExpiresAt: { $gt: new Date() } },
        ],
        ...(options.exceptBookingId
          ? { _id: { $ne: options.exceptBookingId } }
          : {}),
        ...(options.asOf ? { createdAt: { $lte: options.asOf } } : {}),
      })
      .select("startsAt blockEndsAt staffKey")
      .lean<Array<{ startsAt: Date; blockEndsAt: Date; staffKey?: string }>>()
      .exec();
    const booked = rows.map((row) => ({
      start: row.startsAt,
      end: row.blockEndsAt,
      staffKey: row.staffKey ?? null,
    }));
    const blocks = (await blocked).map((block) => ({
      start: block.startsAt,
      end: block.endsAt,
      blocksAll: true,
    }));
    return [...booked, ...blocks];
  }

  private bookable(
    merchantId: string,
    ids?: string[],
    statuses: ServiceBookingStatus[] = ["BOOKABLE"],
  ) {
    return this.productModel
      .find({
        merchantId: new Types.ObjectId(merchantId),
        kind: "SERVICE",
        isArchived: false,
        bookingStatus: { $in: statuses },
        durationMinutes: { $gte: 5 },
        ...(ids
          ? { _id: { $in: ids.map((id) => new Types.ObjectId(id)) } }
          : {}),
      })
      .select(SERVICE_FIELDS)
      .sort({ createdAt: -1 })
      .lean<ServiceRow[]>()
      .exec();
  }
}

/** Paystack channels a shop takes, for the deposit page. */
export const shopChannels = (shop: BookingShop) =>
  getMerchantPaystackChannels(shop.merchant);

function serviceView(service: ServiceRow) {
  return {
    id: String(service._id),
    name: service.name,
    description: service.description,
    imageUrl: service.imageUrl,
    price: service.price,
    compareAtPrice: service.compareAtPrice ?? null,
    categoryId: service.categoryId ? String(service.categoryId) : null,
    durationMinutes: service.durationMinutes,
    gapMinutes: service.gapMinutes ?? 0,
    depositAmount: service.depositAmount ?? null,
    /** No fixed price: customers ask for a quote instead of booking. */
    quoteFirst: service.bookingStatus === "QUOTE_FIRST",
  };
}
