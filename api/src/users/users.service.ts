import {
  Injectable,
  HttpException,
  HttpStatus,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../schemas/user.schema";
import { Supplier, SupplierDocument } from "../schemas/supplier.schema";
import { QRKit, QRKitDocument } from "../schemas/qrkit.schema";
import { Product, ProductDocument } from "../schemas/product.schema";
import { Spot, SpotDocument } from "../schemas/spot.schema";
import { publicSpotAddress } from "../spots/spot-address";
import { Sale, SaleDocument } from "../schemas/sale.schema";
import { Feedback, FeedbackDocument } from "../schemas/feedback.schema";
import { PaystackService } from "./services/paystack.service";
import { PaystackSubaccountsService } from "./services/paystack-subaccounts.service";
import { CloudinaryService } from "./services/cloudinary.service";
import { MerchantReferralsService } from "../merchant-referrals/merchant-referrals.service";
import { SetupProfileDto } from "./dto/setup-profile.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { UpdatePaymentSettingsDto } from "./dto/update-payment-settings.dto";
import { VerifyAccountDto } from "./dto/verify-account.dto";
import { customAlphabet } from "nanoid";

const nanoidAlphanumeric = customAlphabet(
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
);
import { AddBankAccountDto } from "./dto/add-bank-account.dto";
import { UpdateQRKitDto } from "./dto/update-qr-kit.dto";
import {
  getEffectiveTier,
  isLapsed,
  isInGracePeriod,
  getCollectEligibility,
  getNextStep,
  hasCompletedKyc,
  PlanTier,
} from "../merchant-plans/constants/plans";
import {
  UpdateBusinessNameDto,
  UpdateContactDto,
  UpdateActiveHoursSetupDto,
  UpdateEmployeeSetupDto,
  UpdateFulfillmentDto,
  UpdateLocationDto,
  UpdateShopPoliciesDto,
  CustomShopPolicyDto,
  STAFF_ATTENDANCE_MODES,
} from "./dto/shop-setup.dto";
import { NOT_A_SERVICE } from "../products/service-rules";
import { PublicDiscoveryQueryDto } from "../common/dto/public-discovery-query.dto";
import { PLACE_TYPE_GROUPS, PLACE_TYPES } from "./constants/place-types";
import { getSelectablePaystackChannels } from "../payments/paystack-collection-channels";
import {
  assertKeepsPaymentMethod,
  paymentSnapshot,
} from "../payments/payment-availability";
import { normalizeNigerianPhone } from "../common/phone";

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface PlaceTypeCount {
  _id: string;
  count: number;
  imageUrl?: string | null;
}

interface PublicMerchantRecord {
  _id: Types.ObjectId;
  businessName: string;
  merchantSlug?: string;
  businessImageUrl?: string;
  profilePhotoUrl?: string;
  businessIndustry?: string;
  mainAddress?: { state?: string; city?: string };
  businessDescription?: string;
  fullPhoneNumber?: string;
  website?: string;
  socialLinks?: Record<string, string>;
  activeHoursSetup?: UserDocument["activeHoursSetup"];
  profileBannerUrl?: string;
  verificationLevel?: "PRO" | "PROMAX";
}

const SHOP_POLICY_KEYS = [
  "returns",
  "exchanges",
  "cancellations",
  "refunds",
] as const;

const SHOP_POLICY_LABELS: Record<(typeof SHOP_POLICY_KEYS)[number], string> = {
  returns: "Returns",
  exchanges: "Exchanges",
  cancellations: "Cancellations",
  refunds: "Refunds",
};

/**
 * Policies as customers see them: each standard policy with its time limit,
 * then the merchant's own. Null until the merchant has set any.
 */
function publicShopPolicies(policies: User["shopPolicies"]) {
  const customPolicies = policies?.customPolicies ?? [];
  if (!policies?.configuredAt && customPolicies.length === 0) return null;

  const standard = Object.fromEntries(
    SHOP_POLICY_KEYS.map((key) => {
      const withinDays = policies?.appliesWithinDays?.[key];
      return [
        key,
        policies?.[key]
          ? { allowed: true, ...(withinDays ? { withinDays } : {}) }
          : { allowed: false },
      ];
    }),
  );
  return {
    ...standard,
    customPolicies: customPolicies.map((policy) => ({
      id: String(policy._id),
      title: policy.title,
      details: policy.details,
      withinDays: policy.appliesWithinDays,
    })),
  };
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(QRKit.name) private qrKitModel: Model<QRKitDocument>,
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(Spot.name) private spotModel: Model<SpotDocument>,
    @InjectModel(Sale.name) private saleModel: Model<SaleDocument>,
    @InjectModel(Feedback.name)
    private feedbackModel: Model<FeedbackDocument>,
    private paystackService: PaystackService,
    private cloudinaryService: CloudinaryService,
    private merchantReferralsService: MerchantReferralsService,
    private paystackSubaccountsService: PaystackSubaccountsService,
    @InjectModel(Supplier.name)
    private supplierModel: Model<SupplierDocument>,
  ) {}

  async verifyBankAccount(dto: VerifyAccountDto) {
    const result = await this.paystackService.verifyBankAccount(
      dto.accountNumber,
      dto.bankCode,
    );

    return {
      accountName: result.accountName,
      accountNumber: result.accountNumber,
    };
  }

  /** Merchants with an activated QR kit: the ones customers can find. */
  private liveMerchantIds() {
    return this.qrKitModel.distinct("merchantId", {
      activationStatus: "activated",
      merchantId: { $ne: null },
    });
  }

  /** Explore page: live shops counted per place type, in group order. */
  async getPlaceTypes() {
    const counts = await this.userModel
      .aggregate<PlaceTypeCount>([
        {
          $match: {
            role: "merchant",
            businessName: { $exists: true, $ne: "" },
            shopIsLive: true,
            _id: { $in: await this.liveMerchantIds() },
            placeType: { $in: PLACE_TYPES },
          },
        },
        { $sort: { shopWentLiveAt: -1, _id: -1 } },
        {
          $group: {
            _id: "$placeType",
            count: { $sum: 1 },
            imageUrl: {
              $first: { $ifNull: ["$businessImageUrl", "$profilePhotoUrl"] },
            },
          },
        },
      ])
      .exec();
    const byName = new Map(counts.map((entry) => [entry._id, entry]));
    return {
      groups: PLACE_TYPE_GROUPS.map((group) => ({
        title: group.title,
        types: group.types.map((name) => {
          const entry = byName.get(name);
          return {
            name,
            count: entry?.count ?? 0,
            ...(entry?.imageUrl ? { imageUrl: entry.imageUrl } : {}),
          };
        }),
      })),
    };
  }

  async discoverMerchants(query: PublicDiscoveryQueryDto) {
    const search = query.search?.trim();
    const page = query.page || 1;
    const limit = query.limit || 20;
    const phoneNumber =
      search && /^[+\d\s()-]+$/.test(search)
        ? normalizeNigerianPhone(search)
        : "";
    const isPhoneSearch = /^[789]\d{9}$/.test(phoneNumber);
    const filter: Record<string, unknown> = {
      role: "merchant",
      businessName: { $exists: true, $ne: "" },
    };

    if (isPhoneSearch) {
      filter.phoneNumber = phoneNumber;
      filter.phoneCountryCode = "+234";
    } else {
      filter._id = { $in: await this.liveMerchantIds() };
      filter.shopIsLive = true;
      if (query.placeType) filter.placeType = query.placeType;
      if (search) {
        const pattern = new RegExp(escapeRegExp(search), "i");
        filter.$or = [
          { businessName: pattern },
          { merchantSlug: pattern },
          { businessIndustry: pattern },
        ];
      }
    }

    const [merchantRecords, total] = await Promise.all([
      this.userModel
        .find(filter)
        .select(
          "businessName merchantSlug businessImageUrl profilePhotoUrl businessIndustry mainAddress shopWentLiveAt",
        )
        .sort({ shopWentLiveAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.userModel.countDocuments(filter).exec(),
    ]);

    const merchants = merchantRecords as unknown as PublicMerchantRecord[];
    const merchantIds = merchants.map((merchant) => merchant._id);
    const qrKits = await this.qrKitModel
      .find({
        merchantId: { $in: merchantIds },
        activationStatus: "activated",
      })
      .select("merchantId serialNumber isDigital createdAt")
      .sort({ isDigital: -1, createdAt: 1 })
      .lean()
      .exec();
    const serialByMerchant = new Map<string, string>();
    for (const kit of qrKits) {
      const merchantId = String(kit.merchantId);
      if (!serialByMerchant.has(merchantId)) {
        serialByMerchant.set(merchantId, kit.serialNumber);
      }
    }

    return {
      data: merchants.flatMap((merchant) => {
        const serialNumber = serialByMerchant.get(String(merchant._id));
        if (!serialNumber && !isPhoneSearch) return [];

        return [
          {
            id: String(merchant._id),
            businessName: merchant.businessName,
            merchantSlug: merchant.merchantSlug,
            businessImageUrl:
              merchant.businessImageUrl || merchant.profilePhotoUrl,
            businessIndustry: merchant.businessIndustry,
            state: merchant.mainAddress?.state,
            city: merchant.mainAddress?.city,
            serialNumber: serialNumber || "",
          },
        ];
      }),
      meta: {
        page,
        limit,
        total,
        lastPage: Math.ceil(total / limit) || 1,
      },
    };
  }

  private publicMerchantFilter(identifier: string) {
    const normalized = identifier.trim();
    const identity = Types.ObjectId.isValid(normalized)
      ? { _id: new Types.ObjectId(normalized) }
      : { merchantSlug: normalized.toUpperCase() };

    return {
      ...identity,
      role: "merchant",
      businessName: { $exists: true, $ne: "" },
    };
  }

  private async findPublicMerchant(identifier: string) {
    if (!identifier?.trim()) {
      throw new HttpException("Merchant not found", HttpStatus.NOT_FOUND);
    }

    const merchant = await this.userModel
      .findOne(this.publicMerchantFilter(identifier))
      .select(
        "businessName merchantSlug businessImageUrl profilePhotoUrl profileBannerUrl businessIndustry businessDescription fullPhoneNumber mainAddress mainLocation website socialLinks activeHoursSetup shopPolicies verificationLevel planStatus planGraceUntil",
      )
      .lean()
      .exec();

    if (!merchant) {
      throw new HttpException("Merchant not found", HttpStatus.NOT_FOUND);
    }

    return merchant as unknown as PublicMerchantRecord & {
      _id: Types.ObjectId;
      planStatus?: string;
      planGraceUntil?: Date;
      profilePhotoUrl?: string;
      mainAddress?: {
        state?: string;
        city?: string;
        address?: string;
        market?: string;
        shoppingComplex?: string;
        shopNumber?: string;
        landmark?: string;
      };
      mainLocation?: User["mainLocation"];
      shopPolicies?: User["shopPolicies"];
    };
  }

  async getPublicMerchantProfile(identifier: string) {
    const merchant = await this.findPublicMerchant(identifier);
    const merchantId = merchant._id;
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      qrKit,
      spots,
      favoriteCount,
      monthlyVisits,
      salesSummary,
      feedbackSummary,
    ] = await Promise.all([
      this.qrKitModel
        .findOne({ merchantId, activationStatus: "activated" })
        .select("serialNumber isDigital createdAt")
        .sort({ isDigital: -1, createdAt: 1 })
        .lean()
        .exec(),
      this.spotModel
        .find({ merchantId, isActive: true })
        .select(
          "name address location isPrimary state city additionalDetails insideMarket market shoppingComplex shopNumber landmark",
        )
        .sort({ isPrimary: -1, createdAt: 1 })
        .lean()
        .exec(),
      this.userModel.countDocuments({ favoriteMerchants: merchantId }).exec(),
      this.saleModel
        .countDocuments({
          merchantId,
          status: "CONFIRMED",
          createdAt: { $gte: thirtyDaysAgo },
        })
        .exec(),
      this.saleModel
        .aggregate<{
          averageSpend: number;
          orderCount: number;
          itemsSold: number;
        }>([
          { $match: { merchantId, status: "CONFIRMED" } },
          {
            $group: {
              _id: null,
              averageSpend: {
                $avg: {
                  $cond: [
                    { $gt: [{ $ifNull: ["$amountPaid", 0] }, 0] },
                    "$amountPaid",
                    { $ifNull: ["$amount", 0] },
                  ],
                },
              },
              orderCount: {
                $sum: {
                  $cond: [
                    { $gt: [{ $size: { $ifNull: ["$items", []] } }, 0] },
                    1,
                    0,
                  ],
                },
              },
              itemsSold: {
                $sum: { $sum: { $ifNull: ["$items.quantity", []] } },
              },
            },
          },
        ])
        .exec(),
      this.feedbackModel
        .aggregate<{ count: number; averageRating: number }>([
          { $match: { merchantId } },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              averageRating: { $avg: "$rating" },
            },
          },
        ])
        .exec(),
    ]);

    const locations = spots.length
      ? spots.map((spot) => ({
          id: String(spot._id),
          name: spot.name,
          ...publicSpotAddress(spot),
          isPrimary: spot.isPrimary === true,
        }))
      : merchant.mainAddress
        ? [
            {
              id: `main-${String(merchantId)}`,
              name: merchant.businessName,
              ...publicSpotAddress(merchant.mainAddress),
              isPrimary: true,
            },
          ]
        : [];

    const summary = salesSummary[0];
    const reviews = feedbackSummary[0];

    return {
      id: String(merchantId),
      businessName: merchant.businessName,
      merchantSlug: merchant.merchantSlug,
      businessImageUrl: merchant.businessImageUrl || merchant.profilePhotoUrl,
      profileBannerUrl:
        merchant.profileBannerUrl ||
        merchant.businessImageUrl ||
        merchant.profilePhotoUrl,
      businessIndustry: merchant.businessIndustry,
      businessDescription: merchant.businessDescription,
      phoneNumber: merchant.fullPhoneNumber,
      mainAddress: merchant.mainAddress,
      website: merchant.website,
      socialLinks: merchant.socialLinks || {},
      openingHours: merchant.activeHoursSetup?.openingHours || null,
      verificationLevel:
        merchant.planStatus === "verified" ? merchant.verificationLevel : null,
      mapLocation: merchant.mainLocation?.coordinates
        ? {
            latitude: merchant.mainLocation.coordinates[1],
            longitude: merchant.mainLocation.coordinates[0],
          }
        : null,
      shopPolicies: publicShopPolicies(merchant.shopPolicies),
      serialNumber: qrKit?.serialNumber,
      locations,
      stats: {
        monthlyVisits,
        favoriteCount,
        averageSpend: Math.round((summary?.averageSpend || 0) * 100) / 100,
        orderCount: summary?.orderCount || 0,
        itemsSold: summary?.itemsSold || 0,
        feedbackCount: reviews?.count || 0,
        averageRating: Math.round((reviews?.averageRating || 0) * 100) / 100,
      },
    };
  }

  async getPublicMerchantFeedback(identifier: string, page = 1, limit = 20) {
    const merchant = await this.findPublicMerchant(identifier);
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const merchantId = merchant._id;

    const [data, total, summary] = await Promise.all([
      this.feedbackModel
        .find({ merchantId })
        .select("customerName customerPhotoUrl rating comment createdAt")
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean()
        .exec(),
      this.feedbackModel.countDocuments({ merchantId }).exec(),
      this.feedbackModel
        .aggregate<{ averageRating: number }>([
          { $match: { merchantId } },
          { $group: { _id: null, averageRating: { $avg: "$rating" } } },
        ])
        .exec(),
    ]);

    return {
      data: data.map((feedback) => ({
        id: String(feedback._id),
        customerName: feedback.customerName,
        customerPhotoUrl: feedback.customerPhotoUrl,
        rating: feedback.rating,
        comment: feedback.comment,
        createdAt: feedback.createdAt,
      })),
      summary: {
        count: total,
        averageRating: Math.round((summary[0]?.averageRating || 0) * 100) / 100,
      },
      meta: {
        page: safePage,
        lastPage: Math.ceil(total / safeLimit) || 1,
        total,
      },
    };
  }

  /**
   * Post-signup onboarding: saves the user's name and marks onboarding
   * complete.
   */
  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    user.fullName = dto.fullName.trim();
    user.onboardingCompleted = true;
    await user.save();

    return {
      message: "Profile updated successfully",
      user: this.sanitizeUser(user),
    };
  }

  async updatePaymentSettings(userId: string, dto: UpdatePaymentSettingsDto) {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    if (dto.savedCardsCheckoutEnabled || dto.paystackCollectionEnabled) {
      const { canCollect, reason } = getCollectEligibility(user);
      if (!canCollect) {
        const settingLabel = dto.paystackCollectionEnabled
          ? "Paystack payments"
          : "saved-card checkout";
        throw new ForbiddenException({
          message:
            reason === "kyc_incomplete"
              ? `Finish verifying your identity to enable ${settingLabel}.`
              : `Upgrade to a Firespot Business plan to enable ${settingLabel}.`,
          reason,
        });
      }
    }

    if (dto.paystackCollectionChannels !== undefined) {
      const effectiveTier = getEffectiveTier(user);
      if (effectiveTier !== "PRO" && effectiveTier !== "PROMAX") {
        throw new ForbiddenException({
          message: "Upgrade to Firespot Pro to choose payment options.",
          reason: "plan_required",
        });
      }
    }

    const before = paymentSnapshot(user);
    if (dto.savedCardsCheckoutEnabled !== undefined) {
      user.savedCardsCheckoutEnabled = dto.savedCardsCheckoutEnabled;
    }
    if (dto.paystackCollectionEnabled !== undefined) {
      user.paystackCollectionEnabled = dto.paystackCollectionEnabled;
    }
    if (dto.bankTransferEnabled !== undefined) {
      user.bankTransferEnabled = dto.bankTransferEnabled;
    }
    if (dto.paystackCollectionChannels !== undefined) {
      user.paystackCollectionChannels = dto.paystackCollectionChannels;
    }
    assertKeepsPaymentMethod(before, user);
    await user.save();

    return {
      message: "Payment settings updated",
      savedCardsCheckoutEnabled: user.savedCardsCheckoutEnabled !== false,
      paystackCollectionEnabled: user.paystackCollectionEnabled === true,
      bankTransferEnabled: user.bankTransferEnabled !== false,
      paystackCollectionChannels: getSelectablePaystackChannels(user),
    };
  }

  async setupProfile(userId: string, dto: SetupProfileDto) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    // Check if user has already completed setup
    if (
      user.businessName ||
      (user.bankAccounts && user.bankAccounts.length > 0)
    ) {
      throw new HttpException(
        "Profile setup already completed. Bank details cannot be modified.",
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.merchantReferralsService.validateOnboardingAttribution(
      {
        referralCode: dto.referralCode,
        merchantReferralCode: dto.merchantReferralCode,
      },
      user._id,
    );

    // Verify account number with Paystack
    const verification = await this.paystackService.verifyBankAccount(
      dto.accountNumber,
      dto.bankCode,
    );

    // Update user with permanent bank details
    user.businessName = dto.businessName;
    user.businessIndustry = dto.industry;
    user.businessDescription = dto.description;
    if (!user.bankAccounts) {
      user.bankAccounts = [];
    }
    user.bankAccounts.push({
      bankName: dto.bankName,
      bankCode: dto.bankCode,
      accountNumber: dto.accountNumber,
      accountName: verification.accountName,
      isPrimary: true,
    } as any);

    // Becoming a merchant: upgrade role and assign a shareable slug
    user.role = "merchant";
    user.onboardingCompleted = true;
    if (!user.merchantSlug) {
      user.merchantSlug = await this.generateUniqueMerchantSlug();
    }

    await user.save();
    await this.merchantReferralsService.applyOnboardingAttribution(user._id, {
      referralCode: dto.referralCode,
      merchantReferralCode: dto.merchantReferralCode,
    });
    const updatedUser = await this.userModel.findById(user._id).exec();

    return {
      message: "Profile setup completed successfully",
      user: this.sanitizeUser(updatedUser || user),
    };
  }

  private async generateUniqueMerchantSlug(): Promise<string> {
    while (true) {
      const slug = nanoidAlphanumeric(6);
      const existing = await this.userModel.findOne({ merchantSlug: slug });
      if (!existing) {
        return slug;
      }
    }
  }

  private async getMerchantOrThrow(userId: string): Promise<UserDocument> {
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }
    return user;
  }

  async updateBusinessName(userId: string, dto: UpdateBusinessNameDto) {
    const user = await this.getMerchantOrThrow(userId);
    if (user.role !== "merchant") {
      throw new ForbiddenException("Only merchants can update a business name");
    }
    user.businessName = dto.businessName.trim();
    if (dto.placeType !== undefined) user.placeType = dto.placeType;
    await user.save();
    return { businessName: user.businessName, placeType: user.placeType };
  }

  /** Contact details step: business email, website, social links. */
  async updateContact(userId: string, dto: UpdateContactDto) {
    const user = await this.getMerchantOrThrow(userId);

    if (dto.businessEmail !== undefined) user.businessEmail = dto.businessEmail;
    if (dto.website !== undefined) user.website = dto.website;
    if (dto.socialLinks !== undefined) {
      // Merge so clearing one field doesn't wipe the others.
      user.socialLinks = { ...(user.socialLinks || {}), ...dto.socialLinks };
    }

    await user.save();
    return { user: this.sanitizeUser(user) };
  }

  /** Fulfilment step: how customers get goods/services. */
  async updateFulfillment(userId: string, dto: UpdateFulfillmentDto) {
    const user = await this.getMerchantOrThrow(userId);
    user.fulfillment = { ...(user.fulfillment || {}), ...dto };
    await user.save();
    return { user: this.sanitizeUser(user) };
  }

  /** Location step: primary address, branch count, market/plaza flag. */
  async updateLocation(userId: string, dto: UpdateLocationDto) {
    const user = await this.getMerchantOrThrow(userId);

    const {
      branchCount,
      latitude,
      longitude,
      locationAccuracyMeters,
      ...address
    } = dto;
    if ((latitude === undefined) !== (longitude === undefined)) {
      throw new HttpException(
        "Latitude and longitude must be provided together",
        HttpStatus.BAD_REQUEST,
      );
    }

    const addressChanged = (["state", "city", "address"] as const).some(
      (field) =>
        address[field] !== undefined &&
        address[field] !== user.mainAddress?.[field],
    );
    user.mainAddress = { ...(user.mainAddress || {}), ...address };
    if (dto.insideMarket === false) {
      user.mainAddress.market = undefined;
      user.mainAddress.shoppingComplex = undefined;
      user.mainAddress.shopNumber = undefined;
      user.mainAddress.landmark = undefined;
    }
    if (branchCount !== undefined) user.branchCount = branchCount;
    if (latitude !== undefined && longitude !== undefined) {
      user.mainLocation = {
        type: "Point",
        coordinates: [longitude, latitude],
      };
      user.mainLocationAccuracyMeters = locationAccuracyMeters;
      user.mainLocationCapturedAt = new Date();
    } else if (addressChanged) {
      user.mainLocation = undefined;
      user.mainLocationAccuracyMeters = undefined;
      user.mainLocationCapturedAt = undefined;
    }

    await user.save();
    return { user: this.sanitizeUser(user) };
  }

  async updateEmployeeSetup(userId: string, dto: UpdateEmployeeSetupDto) {
    const user = await this.getMerchantOrThrow(userId);

    if (getEffectiveTier(user) !== "PROMAX") {
      throw new HttpException(
        "Employee setup is available on PRO MAX",
        HttpStatus.FORBIDDEN,
      );
    }
    if (dto.staff.length !== dto.employeeCount - 1) {
      throw new HttpException(
        "Select one contact for every employee slot after the owner",
        HttpStatus.BAD_REQUEST,
      );
    }

    const normalizedPhones = dto.staff.map((staff) => staff.phoneNumber);
    if (new Set(normalizedPhones).size !== normalizedPhones.length) {
      throw new HttpException(
        "The same employee cannot be added twice",
        HttpStatus.BAD_REQUEST,
      );
    }
    if (normalizedPhones.includes(user.fullPhoneNumber)) {
      throw new HttpException(
        "The shop owner is already included",
        HttpStatus.BAD_REQUEST,
      );
    }

    user.employeeSetup = {
      employeeCount: dto.employeeCount,
      staff: dto.staff.map((person) => ({
        ...person,
        role: person.role || undefined,
        takesBookings: person.takesBookings === true,
      })),
      configuredAt: new Date(),
    };
    await user.save();
    return { user: this.sanitizeUser(user) };
  }

  async updateShopPolicies(userId: string, dto: UpdateShopPoliciesDto) {
    // Customers always see a limit for a policy that's on, never "anytime".
    const missingLimit = SHOP_POLICY_KEYS.find(
      (key) => dto[key] && !dto.appliesWithinDays?.[key],
    );
    if (missingLimit) {
      throw new HttpException(
        `Set how many days ${SHOP_POLICY_LABELS[missingLimit]} applies within`,
        HttpStatus.BAD_REQUEST,
      );
    }
    const user = await this.getMerchantOrThrow(userId);
    const current = this.currentShopPolicies(user);
    // A time limit only means something for a policy that's on.
    const appliesWithinDays = Object.fromEntries(
      SHOP_POLICY_KEYS.flatMap((key) =>
        dto[key] && dto.appliesWithinDays?.[key]
          ? [[key, dto.appliesWithinDays[key]]]
          : [],
      ),
    );
    user.shopPolicies = {
      returns: dto.returns,
      exchanges: dto.exchanges,
      cancellations: dto.cancellations,
      refunds: dto.refunds,
      appliesWithinDays,
      customPolicies: current.customPolicies ?? [],
      configuredAt: new Date(),
    };
    await user.save();
    return { user: this.sanitizeUser(user) };
  }

  /** The saved policies as a plain object, with every switch defaulting off. */
  private currentShopPolicies(user: UserDocument) {
    const saved = user.shopPolicies as
      (UserDocument["shopPolicies"] & { toObject?: () => unknown }) | undefined;
    const plain = (saved?.toObject ? saved.toObject() : saved) as
      NonNullable<UserDocument["shopPolicies"]> | undefined;
    return {
      returns: false,
      exchanges: false,
      cancellations: false,
      refunds: false,
      ...plain,
    };
  }

  /**
   * Custom policies are saved as they're written; they don't complete the
   * policies step, which needs the main screen saved.
   */
  private async saveCustomShopPolicies(
    userId: string,
    change: (
      policies: NonNullable<
        NonNullable<UserDocument["shopPolicies"]>["customPolicies"]
      >,
    ) => NonNullable<
      NonNullable<UserDocument["shopPolicies"]>["customPolicies"]
    >,
  ) {
    const user = await this.getMerchantOrThrow(userId);
    const current = this.currentShopPolicies(user);
    user.shopPolicies = {
      ...current,
      customPolicies: change(current.customPolicies ?? []),
    };
    await user.save();
    return { user: this.sanitizeUser(user) };
  }

  async addCustomShopPolicy(userId: string, dto: CustomShopPolicyDto) {
    return this.saveCustomShopPolicies(userId, (policies) => [
      ...policies,
      {
        _id: new Types.ObjectId(),
        title: dto.title,
        details: dto.details,
        appliesWithinDays: dto.appliesWithinDays,
      },
    ]);
  }

  async updateCustomShopPolicy(
    userId: string,
    policyId: string,
    dto: CustomShopPolicyDto,
  ) {
    return this.saveCustomShopPolicies(userId, (policies) => {
      this.assertCustomPolicyExists(policies, policyId);
      return policies.map((policy) =>
        String(policy._id) === policyId
          ? {
              ...policy,
              title: dto.title,
              details: dto.details,
              appliesWithinDays: dto.appliesWithinDays,
            }
          : policy,
      );
    });
  }

  async deleteCustomShopPolicy(userId: string, policyId: string) {
    return this.saveCustomShopPolicies(userId, (policies) => {
      this.assertCustomPolicyExists(policies, policyId);
      return policies.filter((policy) => String(policy._id) !== policyId);
    });
  }

  private assertCustomPolicyExists(
    policies: Array<{ _id: Types.ObjectId }>,
    policyId: string,
  ) {
    if (!policies.some((policy) => String(policy._id) === policyId)) {
      throw new NotFoundException("This policy no longer exists");
    }
  }

  async updateActiveHoursSetup(userId: string, dto: UpdateActiveHoursSetupDto) {
    const user = await this.getMerchantOrThrow(userId);
    this.validateWeek(dto.openingHours.days, "Opening hours");

    const appointment = dto.appointmentAndReservation;
    if (appointment) this.validateAppointment(appointment);
    if (
      appointment?.attendanceMode &&
      STAFF_ATTENDANCE_MODES.includes(appointment.attendanceMode) &&
      getEffectiveTier(user) !== "PROMAX"
    ) {
      throw new HttpException(
        "Choosing staff for bookings needs PRO MAX",
        HttpStatus.FORBIDDEN,
      );
    }

    // A shop without bookings sends hours alone; an earlier booking setup
    // stays as it was in case the merchant turns Reservations back on.
    const keptAppointment =
      appointment || user.activeHoursSetup?.appointmentAndReservation;

    user.activeHoursSetup = {
      openingHours: dto.openingHours,
      ...(keptAppointment
        ? { appointmentAndReservation: keptAppointment }
        : {}),
      configuredAt: new Date(),
    };
    await user.save();
    return { user: this.sanitizeUser(user) };
  }

  /** Every day of the week once, at least one open, with real times. */
  private validateWeek(
    days: UpdateActiveHoursSetupDto["openingHours"]["days"],
    label: string,
  ) {
    if (days.length !== 7 || new Set(days.map((day) => day.day)).size !== 7) {
      throw new HttpException(
        `${label} must contain each day of the week`,
        HttpStatus.BAD_REQUEST,
      );
    }
    const enabled = days.filter((day) => day.enabled);
    if (enabled.length === 0) {
      throw new HttpException(
        `${label} must include at least one open day`,
        HttpStatus.BAD_REQUEST,
      );
    }
    for (const day of enabled) {
      if (!day.opensAt || !day.closesAt || day.opensAt === day.closesAt) {
        throw new HttpException(
          `${label} requires different opening and closing times`,
          HttpStatus.BAD_REQUEST,
        );
      }
      day.closesNextDay = day.closesAt < day.opensAt;
    }
  }

  private validateAppointment(
    appointment: NonNullable<
      UpdateActiveHoursSetupDto["appointmentAndReservation"]
    >,
  ) {
    this.validateWeek(appointment.bookableHours.days, "Bookable hours");

    if (appointment.bookingType === "SPACE") {
      if (
        !appointment.capacity.guestsAtOnce ||
        !appointment.capacity.largestGroup
      ) {
        throw new HttpException(
          "Guest capacity and largest group are required",
          HttpStatus.BAD_REQUEST,
        );
      }
      if (
        appointment.capacity.largestGroup > appointment.capacity.guestsAtOnce
      ) {
        throw new HttpException(
          "Largest group cannot exceed guests at once",
          HttpStatus.BAD_REQUEST,
        );
      }
      appointment.capacity.customersAtOnce = undefined;
    } else {
      if (!appointment.capacity.customersAtOnce) {
        throw new HttpException(
          "Customer capacity is required",
          HttpStatus.BAD_REQUEST,
        );
      }
      appointment.capacity.guestsAtOnce = undefined;
      appointment.capacity.largestGroup = undefined;
    }

    if (
      appointment.deposit.depositType === "PERCENTAGE" &&
      appointment.deposit.amount > 100
    ) {
      throw new HttpException(
        "Percentage deposit cannot exceed 100",
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /** Marks the shop live. Reversible only by support for now. */
  async goLive(userId: string) {
    const user = await this.getMerchantOrThrow(userId);
    if (!user.shopIsLive) {
      user.shopIsLive = true;
      user.shopWentLiveAt = new Date();
      await user.save();
    }
    return { shopIsLive: true, shopWentLiveAt: user.shopWentLiveAt };
  }

  /**
   * The shop-setup checklist. Completion for each actionable item is derived
   * here so the client renders a single server-owned source of truth. Items
   * without an implemented setup flow remain locked and excluded from totals.
   */
  async getShopSetup(userId: string) {
    const user = await this.getMerchantOrThrow(userId);
    const merchantId = user._id as Types.ObjectId;

    const tier = getEffectiveTier(user);
    const bookingsEligible = tier === "PRO" || tier === "PROMAX";
    const [productCount, activeKitCount, supplierCount, serviceCount] =
      await Promise.all([
      this.productModel.countDocuments({ merchantId, ...NOT_A_SERVICE }),
      this.qrKitModel.countDocuments({
        merchantId,
        activationStatus: "activated",
      }),
      this.supplierModel.countDocuments({ merchantId }),
      bookingsEligible
        ? this.productModel.countDocuments({
            merchantId,
            kind: "SERVICE",
            isArchived: false,
          })
        : 0,
    ]);
    const bookingSetup = user.activeHoursSetup?.appointmentAndReservation;

    const social = user.socialLinks || {};
    const hasSocial = Object.values(social).some((v) => Boolean(v));

    const employeeEligible = tier === "PROMAX";
    const actionable = [
      {
        key: "about",
        done: Boolean(
          user.businessName &&
          user.businessDescription &&
          user.businessIndustry,
        ),
      },
      { key: "bank", done: (user.bankAccounts?.length || 0) > 0 },
      { key: "verify", done: hasCompletedKyc(user) },
      {
        key: "contact",
        done: Boolean(user.businessEmail || user.website || hasSocial),
      },
      {
        key: "fulfillment",
        done: Object.values(user.fulfillment || {}).some((v) => Boolean(v)),
      },
      {
        key: "locations",
        done: Boolean(user.mainAddress?.state && user.mainAddress?.address),
      },
      { key: "firstItem", done: productCount > 0 },
      { key: "qrKit", done: activeKitCount > 0 },
      { key: "suppliers", done: supplierCount > 0 },
      {
        key: "policies",
        done: Boolean(user.shopPolicies?.configuredAt),
      },
      {
        key: "operatingHours",
        done: Boolean(user.activeHoursSetup?.configuredAt),
      },
      ...(employeeEligible
        ? [
            {
              key: "employees",
              done: Boolean(user.employeeSetup?.configuredAt),
            },
          ]
        : []),
      ...(bookingsEligible
        ? [
            {
              key: "bookings",
              done:
                serviceCount > 0 &&
                bookingSetup?.bookingType === "APPOINTMENT" &&
                Boolean(bookingSetup.attendanceMode),
            },
          ]
        : []),
    ].map((item) => ({ ...item, locked: false }));

    const locked = [...(bookingsEligible ? [] : ["bookings"]), "charges"].map(
      (key) => ({ key, done: false, locked: true }),
    );

    const gated = employeeEligible
      ? []
      : [{ key: "employees", done: false, locked: false }];

    const completedCount = actionable.filter((i) => i.done).length;

    return {
      items: [...actionable, ...gated, ...locked],
      completedCount,
      total: actionable.length,
      isLive: user.shopIsLive === true,
    };
  }

  async updateProfilePhoto(userId: string, file: Express.Multer.File) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    // Delete old photo if exists
    if (user.profilePhotoPublicId) {
      await this.cloudinaryService.deleteImage(user.profilePhotoPublicId);
    }

    // Upload new photo
    const upload = await this.cloudinaryService.uploadImage(file.buffer);

    user.profilePhotoUrl = upload.url;
    user.profilePhotoPublicId = upload.publicId;

    await user.save();

    return {
      message: "Profile photo updated successfully",
      profilePhotoUrl: user.profilePhotoUrl,
    };
  }

  async updateProfileBanner(userId: string, file: Express.Multer.File) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    if (user.profileBannerPublicId) {
      await this.cloudinaryService.deleteImage(user.profileBannerPublicId);
    }

    const upload = await this.cloudinaryService.uploadBanner(file.buffer);
    user.profileBannerUrl = upload.url;
    user.profileBannerPublicId = upload.publicId;
    await user.save();

    return {
      message: "Profile banner updated successfully",
      profileBannerUrl: user.profileBannerUrl,
    };
  }

  async updateBusinessImage(userId: string, file: Express.Multer.File) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    if (user.businessImagePublicId) {
      await this.cloudinaryService.deleteImage(user.businessImagePublicId);
    }

    const upload = await this.cloudinaryService.uploadBusinessImage(
      file.buffer,
    );
    user.businessImageUrl = upload.url;
    user.businessImagePublicId = upload.publicId;
    await user.save();

    return {
      message: "Business image updated successfully",
      businessImageUrl: user.businessImageUrl,
    };
  }

  async getUserProfile(userId: string) {
    const user = await this.userModel
      .findById(userId)
      .select("-otpCode -otpExpiresAt");

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    return this.sanitizeUser(user);
  }

  async addBankAccount(userId: string, dto: AddBankAccountDto) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    // Verify account number with Paystack
    const verification = await this.paystackService.verifyBankAccount(
      dto.accountNumber,
      dto.bankCode,
    );

    // Check if account already exists
    const existingAccount = user.bankAccounts?.find(
      (acc) =>
        acc.accountNumber === dto.accountNumber &&
        acc.bankCode === dto.bankCode,
    );

    if (existingAccount) {
      throw new HttpException(
        "This bank account is already added to your profile",
        HttpStatus.BAD_REQUEST,
      );
    }

    // Initialize bankAccounts array if it doesn't exist
    if (!user.bankAccounts) {
      user.bankAccounts = [];
    }

    // If setting as primary, unset other primary accounts
    if (dto.isPrimary) {
      user.bankAccounts.forEach((acc) => {
        acc.isPrimary = false;
      });
    } else if (user.bankAccounts.length === 0) {
      // First account is always primary
      dto.isPrimary = true;
    }

    // Add new bank account
    user.bankAccounts.push({
      bankName: dto.bankName,
      bankCode: dto.bankCode,
      accountNumber: dto.accountNumber,
      accountName: verification.accountName,
      isPrimary: dto.isPrimary || false,
      isEnabled: true,
    } as any);

    await user.save();
    await this.paystackSubaccountsService.ensureForUser(user);

    return {
      message: "Bank account added successfully",
      bankAccount: {
        bankName: dto.bankName,
        bankCode: dto.bankCode,
        accountNumber: dto.accountNumber,
        accountName: verification.accountName,
        isPrimary: dto.isPrimary || false,
        isEnabled: true,
      },
    };
  }

  async getBankAccounts(userId: string) {
    const user = await this.userModel.findById(userId).select("bankAccounts");

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    return {
      bankAccounts: user.bankAccounts || [],
    };
  }

  async setPrimaryBankAccount(userId: string, accountNumber: string) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    if (!user.bankAccounts || user.bankAccounts.length === 0) {
      throw new HttpException(
        "No bank accounts found. Please add a bank account first.",
        HttpStatus.BAD_REQUEST,
      );
    }

    // Find the account to set as primary
    const account = user.bankAccounts.find(
      (acc) => acc.accountNumber === accountNumber,
    );

    if (!account) {
      throw new HttpException("Bank account not found", HttpStatus.NOT_FOUND);
    }

    // Unset all primary accounts
    user.bankAccounts.forEach((acc) => {
      acc.isPrimary = false;
    });

    // Set the selected account as primary
    account.isPrimary = true;

    await user.save();
    await this.paystackSubaccountsService.ensureForUser(user);

    return {
      message: "Primary bank account updated successfully",
      bankAccount: account,
    };
  }

  async setBankAccountEnabled(
    userId: string,
    accountNumber: string,
    enabled: boolean,
  ) {
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    const account = user.bankAccounts?.find(
      (item) => item.accountNumber === accountNumber,
    );
    if (!account) {
      throw new HttpException("Bank account not found", HttpStatus.NOT_FOUND);
    }

    const before = paymentSnapshot(user);
    account.isEnabled = enabled;
    assertKeepsPaymentMethod(before, user);
    await user.save();

    return {
      message: `Bank account ${enabled ? "enabled" : "disabled"}`,
      bankAccount: account,
    };
  }

  async deleteBankAccount(userId: string, accountNumber: string) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    if (!user.bankAccounts || user.bankAccounts.length === 0) {
      throw new HttpException("No bank accounts found", HttpStatus.BAD_REQUEST);
    }

    // Can't delete if it's the only account
    if (user.bankAccounts.length === 1) {
      throw new HttpException(
        "Cannot delete the only bank account. Please add another account first.",
        HttpStatus.BAD_REQUEST,
      );
    }

    const accountIndex = user.bankAccounts.findIndex(
      (acc) => acc.accountNumber === accountNumber,
    );

    if (accountIndex === -1) {
      throw new HttpException("Bank account not found", HttpStatus.NOT_FOUND);
    }

    const wasPrimary = user.bankAccounts[accountIndex].isPrimary;
    const before = paymentSnapshot(user);

    // Remove the account
    user.bankAccounts.splice(accountIndex, 1);
    assertKeepsPaymentMethod(before, user);

    // If deleted account was primary, set first account as primary
    if (wasPrimary && user.bankAccounts.length > 0) {
      user.bankAccounts[0].isPrimary = true;
    }

    await user.save();
    if (wasPrimary) {
      await this.paystackSubaccountsService.ensureForUser(user);
    }

    return {
      message: "Bank account deleted successfully",
    };
  }

  async updateMerchantSlug(userId: string, slug: string) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    // Validate slug format (6 alphanumeric characters)
    if (!/^[A-Z0-9]{6}$/i.test(slug)) {
      throw new HttpException(
        "Merchant slug must be exactly 6 alphanumeric characters",
        HttpStatus.BAD_REQUEST,
      );
    }

    // Check if slug is already taken
    const existingUser = await this.userModel.findOne({
      merchantSlug: slug.toUpperCase(),
      _id: { $ne: userId },
    });

    if (existingUser) {
      throw new HttpException(
        "This merchant slug is already taken",
        HttpStatus.BAD_REQUEST,
      );
    }

    user.merchantSlug = slug.toUpperCase();
    await user.save();

    return {
      message: "Merchant slug updated successfully",
      merchantSlug: user.merchantSlug,
    };
  }

  async getUserQRKits(userId: string) {
    // Convert string userId to ObjectId for proper querying
    // Mongoose should handle this automatically, but being explicit ensures it works
    const userObjectId = new Types.ObjectId(userId);

    const qrKits = await this.qrKitModel
      .find({ merchantId: userObjectId })
      .sort({ createdAt: -1 })
      .exec();

    return {
      data: qrKits,
      pagination: {
        page: 1,
        limit: qrKits.length,
        total: qrKits.length,
        totalPages: 1,
      },
    };
  }

  async getUserQRKitById(userId: string, qrKitId: string) {
    const userObjectId = new Types.ObjectId(userId);
    const qrKitObjectId = new Types.ObjectId(qrKitId);

    const qrKit = await this.qrKitModel
      .findOne({ _id: qrKitObjectId, merchantId: userObjectId })
      .exec();

    if (!qrKit) {
      throw new HttpException(
        "QR kit not found or does not belong to you",
        HttpStatus.NOT_FOUND,
      );
    }

    return qrKit;
  }

  async updateUserQRKit(userId: string, qrKitId: string, dto: UpdateQRKitDto) {
    const userObjectId = new Types.ObjectId(userId);
    const qrKitObjectId = new Types.ObjectId(qrKitId);

    const qrKit = await this.qrKitModel
      .findOne({ _id: qrKitObjectId, merchantId: userObjectId })
      .exec();

    if (!qrKit) {
      throw new HttpException(
        "QR kit not found or does not belong to you",
        HttpStatus.NOT_FOUND,
      );
    }

    if (dto.name !== undefined) {
      qrKit.name = dto.name;
    }
    if (dto.collectFeedback !== undefined) {
      qrKit.collectFeedback = dto.collectFeedback;
    }

    await qrKit.save();

    return {
      message: "QR kit updated successfully",
      qrKit,
    };
  }

  async registerFcmToken(userId: string, token: string) {
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }

    if (!user.fcmTokens) {
      user.fcmTokens = [];
    }

    // Add token if it doesn't already exist
    if (!user.fcmTokens.includes(token)) {
      user.fcmTokens.push(token);
      await user.save();
    }

    return { message: "FCM token registered successfully" };
  }

  private toMerchantSummary(merchant: any) {
    return {
      id: merchant._id,
      businessName: merchant.businessName,
      merchantSlug: merchant.merchantSlug,
      businessImageUrl: merchant.businessImageUrl || merchant.profilePhotoUrl,
      businessIndustry: merchant.businessIndustry,
      verificationLevel: merchant.verificationLevel,
    };
  }

  async getFavoriteMerchants(userId: string) {
    const user = await this.userModel
      .findById(userId)
      .populate(
        "favoriteMerchants",
        "businessName merchantSlug businessImageUrl profilePhotoUrl businessIndustry verificationLevel",
      )
      .exec();
    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }
    const favorites = (user.favoriteMerchants || []) as any[];
    return { favorites: favorites.map((m) => this.toMerchantSummary(m)) };
  }

  async addFavoriteMerchant(userId: string, merchantId: string) {
    if (!Types.ObjectId.isValid(merchantId)) {
      throw new HttpException("Invalid merchant id", HttpStatus.BAD_REQUEST);
    }
    const merchant = await this.userModel
      .findOne({ _id: merchantId, role: "merchant" })
      .exec();
    if (!merchant) {
      throw new HttpException("Merchant not found", HttpStatus.NOT_FOUND);
    }
    await this.userModel
      .updateOne(
        { _id: userId },
        { $addToSet: { favoriteMerchants: new Types.ObjectId(merchantId) } },
      )
      .exec();
    return this.getFavoriteMerchants(userId);
  }

  async removeFavoriteMerchant(userId: string, merchantId: string) {
    if (!Types.ObjectId.isValid(merchantId)) {
      throw new HttpException("Invalid merchant id", HttpStatus.BAD_REQUEST);
    }
    await this.userModel
      .updateOne(
        { _id: userId },
        { $pull: { favoriteMerchants: new Types.ObjectId(merchantId) } },
      )
      .exec();
    return this.getFavoriteMerchants(userId);
  }

  private sanitizeUser(user: UserDocument) {
    return {
      id: user._id,
      phoneNumber: user.phoneNumber,
      phoneCountryCode: user.phoneCountryCode,
      fullPhoneNumber: user.fullPhoneNumber,
      fullName: user.fullName,
      role: user.role,
      onboardingCompleted: user.onboardingCompleted === true,
      businessName: user.businessName,
      businessIndustry: user.businessIndustry,
      businessDescription: user.businessDescription,
      // Shop setup fields (drive the setup forms' prefill + the checklist)
      businessEmail: user.businessEmail || null,
      website: user.website || null,
      socialLinks: user.socialLinks || null,
      fulfillment: user.fulfillment || null,
      mainAddress: user.mainAddress || null,
      mainLocation: user.mainLocation || null,
      mainLocationAccuracyMeters: user.mainLocationAccuracyMeters ?? null,
      mainLocationCapturedAt: user.mainLocationCapturedAt || null,
      personalLocation: user.personalLocation || null,
      personalLocationAccuracyMeters:
        user.personalLocationAccuracyMeters ?? null,
      personalLocationCapturedAt: user.personalLocationCapturedAt || null,
      branchCount: user.branchCount ?? null,
      employeeSetup: user.employeeSetup || null,
      shopPolicies: user.shopPolicies || null,
      activeHoursSetup: user.activeHoursSetup || null,
      shopIsLive: user.shopIsLive === true,
      merchantSlug: user.merchantSlug,
      merchantReferralCode: user.merchantReferralCode || null,
      referralSource: user.referralSource || null,
      availableKitEntitlements: user.availableKitEntitlements || 0,
      bankAccounts: user.bankAccounts || [],
      businessImageUrl: user.businessImageUrl,
      profilePhotoUrl: user.profilePhotoUrl,
      profileBannerUrl: user.profileBannerUrl,
      // Merchant plan + verification state (drives the badge and upgrade UI)
      planTier: user.planTier || null,
      planStatus: user.planStatus || "none",
      nextKycStep: user.planTier
        ? getNextStep(user.planTier as PlanTier, (user.kyc || {}) as any)
            ?.key || null
        : null,
      verificationLevel: user.verificationLevel || null,
      planCurrentPeriodEnd: user.planCurrentPeriodEnd || null,
      // Lapse state. `effectiveTier` is what the merchant can actually use
      // right now; `effectiveVerificationLevel` is null while lapsed so the
      // badge disappears without the UI needing its own rule.
      planGraceUntil: user.planGraceUntil || null,
      effectiveTier: getEffectiveTier(user) || null,
      isLapsed: isLapsed(user),
      isInGracePeriod: isInGracePeriod(user),
      effectiveVerificationLevel: isLapsed(user)
        ? null
        : user.verificationLevel || null,
      // Collecting needs a plan AND completed KYC; recording never does.
      canCollect: getCollectEligibility(user).canCollect,
      collectBlockedReason: getCollectEligibility(user).reason,
      hasPayoutAccount: Boolean(user.paystackSubaccountCode),
      savedCardsCheckoutEnabled: user.savedCardsCheckoutEnabled !== false,
      paystackCollectionEnabled: user.paystackCollectionEnabled === true,
      bankTransferEnabled: user.bankTransferEnabled !== false,
      paystackCollectionChannels: getSelectablePaystackChannels(user),
      savedCards: [...(user.savedCards || [])]
        .sort(
          (a, b) =>
            (b.lastUsedAt || b.createdAt || new Date(0)).getTime() -
            (a.lastUsedAt || a.createdAt || new Date(0)).getTime(),
        )
        .map((c) => ({
          id: String(c._id),
          brand: c.brand || "card",
          last4: c.last4 || "••••",
          expMonth: c.expMonth,
          expYear: c.expYear,
          bank: c.bank,
          cardType: c.cardType,
          createdAt: c.createdAt,
          lastUsedAt: c.lastUsedAt,
        })),
      // Used by the client to re-surface the upgrade prompt once per login
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async getSavedCards(userId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }
    return [...(user.savedCards || [])]
      .sort(
        (a, b) =>
          (b.lastUsedAt || b.createdAt || new Date(0)).getTime() -
          (a.lastUsedAt || a.createdAt || new Date(0)).getTime(),
      )
      .map((c) => ({
        id: String(c._id),
        brand: c.brand || "card",
        last4: c.last4 || "••••",
        expMonth: c.expMonth,
        expYear: c.expYear,
        bank: c.bank,
        cardType: c.cardType,
        createdAt: c.createdAt,
        lastUsedAt: c.lastUsedAt,
      }));
  }

  async deleteSavedCard(userId: string, cardId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new HttpException("User not found", HttpStatus.NOT_FOUND);
    }
    const countBefore = user.savedCards?.length || 0;
    user.savedCards = (user.savedCards || []).filter(
      (c) => String(c._id) !== cardId,
    );
    if ((user.savedCards?.length || 0) === countBefore) {
      throw new HttpException("Card not found", HttpStatus.NOT_FOUND);
    }
    await user.save();
    return { success: true, message: "Card removed successfully" };
  }
}
