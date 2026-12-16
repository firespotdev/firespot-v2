import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  FileTypeValidator,
  MaxFileSizeValidator,
  Query,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
  ApiParam,
} from "@nestjs/swagger";
import { FileInterceptor } from "@nestjs/platform-express";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { UsersService } from "./users.service";
import { PaystackService } from "./services/paystack.service";
import { AddBankAccountDto } from "./dto/add-bank-account.dto";
import { BUSINESS_INDUSTRIES } from "./constants/business-industries";
import { SetupProfileDto } from "./dto/setup-profile.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { UpdatePaymentSettingsDto } from "./dto/update-payment-settings.dto";
import { UpdateBankAccountVisibilityDto } from "./dto/update-bank-account-visibility.dto";
import { UpdateMerchantSlugDto } from "./dto/update-merchant-slug.dto";
import { UpdateQRKitDto } from "./dto/update-qr-kit.dto";
import { VerifyAccountDto } from "./dto/verify-account.dto";
import { RegisterFcmTokenDto } from "./dto/register-fcm-token.dto";
import {
  UpdateBusinessNameDto,
  UpdateActiveHoursSetupDto,
  UpdateContactDto,
  UpdateEmployeeSetupDto,
  UpdateFulfillmentDto,
  UpdateLocationDto,
  UpdateShopPoliciesDto,
  CustomShopPolicyDto,
} from "./dto/shop-setup.dto";
import { PublicDiscoveryQueryDto } from "../common/dto/public-discovery-query.dto";
import { UpdateCurrentLocationDto } from "./dto/update-current-location.dto";
import { CurrentLocationService } from "./current-location.service";

@ApiTags("public-merchants")
@Controller("public/merchants")
export class PublicMerchantsController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({
    summary: "Discover live shops or find a merchant by phone number",
  })
  discover(@Query() query: PublicDiscoveryQueryDto) {
    return this.usersService.discoverMerchants(query);
  }

  @Get("place-types")
  @ApiOperation({ summary: "Live shops counted per place type for Explore" })
  getPlaceTypes() {
    return this.usersService.getPlaceTypes();
  }

  @Get(":identifier/feedback")
  @ApiOperation({ summary: "Get public feedback for a live merchant" })
  getFeedback(
    @Param("identifier") identifier: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.usersService.getPublicMerchantFeedback(
      identifier,
      Number(page) || 1,
      Number(limit) || 20,
    );
  }

  @Get(":identifier")
  @ApiOperation({ summary: "Get a live merchant's public business profile" })
  getProfile(@Param("identifier") identifier: string) {
    return this.usersService.getPublicMerchantProfile(identifier);
  }
}

@ApiTags("users")
@Controller("users")
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly paystackService: PaystackService,
    private readonly currentLocationService: CurrentLocationService,
  ) {}

  @Get("industries")
  @ApiOperation({
    summary: "Get list of business industries",
    description:
      "Canonical list of industries for merchant setup. The industry submitted to merchant-setup must be one of these values.",
  })
  @ApiResponse({
    status: 200,
    description: "List of industries",
    schema: {
      type: "object",
      properties: {
        industries: {
          type: "array",
          items: { type: "string", example: "Food & Drinks" },
        },
      },
    },
  })
  getIndustries() {
    return { industries: BUSINESS_INDUSTRIES };
  }

  @Get("banks")
  @ApiOperation({
    summary: "Get list of Nigerian banks",
    description:
      "Retrieves a list of all Nigerian banks from Paystack. Used for bank selection during profile setup.",
  })
  @ApiResponse({
    status: 200,
    description: "List of banks retrieved successfully",
    schema: {
      type: "object",
      properties: {
        banks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string", example: "Access Bank" },
              code: { type: "string", example: "044" },
              slug: { type: "string", example: "access-bank" },
            },
          },
        },
      },
    },
  })
  async getBanks() {
    const banks = await this.paystackService.getBanks();
    return {
      banks: banks.map((bank) => ({
        name: bank.name,
        code: bank.code,
        slug: bank.slug,
      })),
    };
  }

  @Post("bank-accounts/resolve")
  @ApiOperation({
    summary: "Resolve bank account",
    description:
      "Verifies a bank account number and returns the account name. Uses Paystack API.",
  })
  @ApiResponse({
    status: 200,
    description: "Account resolved successfully",
    schema: {
      type: "object",
      properties: {
        accountName: { type: "string", example: "JOHN DOE" },
        accountNumber: { type: "string", example: "0123456789" },
      },
    },
  })
  @ApiResponse({ status: 400, description: "Invalid account details" })
  async resolveAccount(@Body() dto: VerifyAccountDto) {
    return this.usersService.verifyBankAccount(dto);
  }

  @Post("bank-accounts")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Add bank account",
    description:
      "Adds a new bank account to the user's profile. Verifies the account with Paystack before adding.",
  })
  @ApiResponse({
    status: 201,
    description: "Bank account added successfully",
    schema: {
      type: "object",
      properties: {
        message: { type: "string", example: "Bank account added successfully" },
        bankAccount: {
          type: "object",
          properties: {
            bankName: { type: "string", example: "Access Bank" },
            bankCode: { type: "string", example: "044" },
            accountNumber: { type: "string", example: "0123456789" },
            accountName: { type: "string", example: "JOHN DOE" },
            isPrimary: { type: "boolean", example: false },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Invalid account details or account already exists",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async addBankAccount(@Request() req, @Body() dto: AddBankAccountDto) {
    return this.usersService.addBankAccount(req.user.userId, dto);
  }

  @Get("bank-accounts")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Get bank accounts",
    description:
      "Retrieves all bank accounts associated with the authenticated user.",
  })
  @ApiResponse({
    status: 200,
    description: "Bank accounts retrieved successfully",
    schema: {
      type: "object",
      properties: {
        bankAccounts: {
          type: "array",
          items: {
            type: "object",
            properties: {
              bankName: { type: "string" },
              bankCode: { type: "string" },
              accountNumber: { type: "string" },
              accountName: { type: "string" },
              isPrimary: { type: "boolean" },
              createdAt: { type: "string", format: "date-time" },
              updatedAt: { type: "string", format: "date-time" },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async getBankAccounts(@Request() req) {
    return this.usersService.getBankAccounts(req.user.userId);
  }

  @Patch("bank-accounts/:accountNumber/primary")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Set primary bank account",
    description:
      "Sets a bank account as the primary account. Only one account can be primary at a time.",
  })
  @ApiParam({
    name: "accountNumber",
    description: "Account number to set as primary",
    example: "0123456789",
  })
  @ApiResponse({
    status: 200,
    description: "Primary bank account updated successfully",
  })
  @ApiResponse({
    status: 400,
    description: "No bank accounts found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 404,
    description: "Bank account not found",
  })
  async setPrimaryBankAccount(
    @Request() req,
    @Param("accountNumber") accountNumber: string,
  ) {
    return this.usersService.setPrimaryBankAccount(
      req.user.userId,
      accountNumber,
    );
  }

  @Patch("bank-accounts/:accountNumber/visibility")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Set whether customers can see a bank account" })
  @ApiResponse({ status: 200, description: "Bank account visibility updated" })
  @ApiResponse({ status: 404, description: "Bank account not found" })
  async setBankAccountEnabled(
    @Request() req,
    @Param("accountNumber") accountNumber: string,
    @Body() dto: UpdateBankAccountVisibilityDto,
  ) {
    return this.usersService.setBankAccountEnabled(
      req.user.userId,
      accountNumber,
      dto.enabled,
    );
  }

  @Delete("bank-accounts/:accountNumber")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Delete bank account",
    description:
      "Deletes a bank account from the user's profile. Cannot delete the only remaining account.",
  })
  @ApiParam({
    name: "accountNumber",
    description: "Account number to delete",
    example: "0123456789",
  })
  @ApiResponse({
    status: 200,
    description: "Bank account deleted successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Cannot delete the only bank account",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 404,
    description: "Bank account not found",
  })
  async deleteBankAccount(
    @Request() req,
    @Param("accountNumber") accountNumber: string,
  ) {
    return this.usersService.deleteBankAccount(req.user.userId, accountNumber);
  }

  @Patch("photo")
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor("photo"))
  @ApiBearerAuth("JWT-auth")
  @ApiConsumes("multipart/form-data")
  @ApiOperation({
    summary: "Update profile photo",
    description:
      "Uploads a new profile photo. Accepts JPG, JPEG, PNG, or WEBP formats. Maximum file size is 5MB.",
  })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        photo: {
          type: "string",
          format: "binary",
          description:
            "Profile photo image file (JPG, JPEG, PNG, WEBP, max 5MB)",
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: "Profile photo updated successfully",
    schema: {
      type: "object",
      properties: {
        message: {
          type: "string",
          example: "Profile photo updated successfully",
        },
        profilePhotoUrl: {
          type: "string",
          example: "https://res.cloudinary.com/.../profile.jpg",
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Invalid file type or file too large",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async updatePhoto(
    @Request() req,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }), // 5MB
          new FileTypeValidator({ fileType: /(jpg|jpeg|png|webp)$/ }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.usersService.updateProfilePhoto(req.user.userId, file);
  }

  @Patch("business-image")
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor("businessImage"))
  @ApiBearerAuth("JWT-auth")
  @ApiConsumes("multipart/form-data")
  @ApiOperation({ summary: "Update merchant business image" })
  async updateBusinessImage(
    @Request() req,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: /(jpg|jpeg|png|webp)$/ }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.usersService.updateBusinessImage(req.user.userId, file);
  }

  @Patch("banner")
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor("banner"))
  @ApiBearerAuth("JWT-auth")
  @ApiConsumes("multipart/form-data")
  @ApiOperation({ summary: "Update merchant profile banner" })
  async updateBanner(
    @Request() req,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: /(jpg|jpeg|png|webp)$/ }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.usersService.updateProfileBanner(req.user.userId, file);
  }

  @Post("fcm-token")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Register FCM token",
    description:
      "Registers a browser/device FCM token for the authenticated user to receive push notifications.",
  })
  @ApiResponse({
    status: 201,
    description: "FCM token registered successfully",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized",
  })
  async registerFcmToken(@Request() req, @Body() dto: RegisterFcmTokenDto) {
    return this.usersService.registerFcmToken(req.user.userId, dto.token);
  }

  @Get("favorites")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "List saved (Faves) merchants",
    description:
      "Returns the merchants the authenticated user has saved to their Faves.",
  })
  @ApiResponse({ status: 200, description: "Favorite merchants returned" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  async getFavorites(@Request() req) {
    return this.usersService.getFavoriteMerchants(req.user.userId);
  }

  @Post("favorites/:merchantId")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Add a merchant to Faves",
    description: "Saves a merchant to the authenticated user's Faves.",
  })
  @ApiParam({ name: "merchantId", description: "Merchant user id" })
  @ApiResponse({ status: 201, description: "Merchant added to Faves" })
  @ApiResponse({ status: 404, description: "Merchant not found" })
  async addFavorite(@Request() req, @Param("merchantId") merchantId: string) {
    return this.usersService.addFavoriteMerchant(req.user.userId, merchantId);
  }

  @Delete("favorites/:merchantId")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Remove a merchant from Faves",
    description: "Removes a merchant from the authenticated user's Faves.",
  })
  @ApiParam({ name: "merchantId", description: "Merchant user id" })
  @ApiResponse({ status: 200, description: "Merchant removed from Faves" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  async removeFavorite(
    @Request() req,
    @Param("merchantId") merchantId: string,
  ) {
    return this.usersService.removeFavoriteMerchant(
      req.user.userId,
      merchantId,
    );
  }

  @Patch("me/profile")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Update name (onboarding)",
    description:
      "Saves the user's first and last name and marks onboarding as completed.",
  })
  @ApiResponse({
    status: 200,
    description: "Profile updated successfully",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async updateProfile(@Request() req, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(req.user.userId, dto);
  }

  @Patch("me/payment-settings")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Update merchant payment settings" })
  async updatePaymentSettings(
    @Request() req,
    @Body() dto: UpdatePaymentSettingsDto,
  ) {
    return this.usersService.updatePaymentSettings(req.user.userId, dto);
  }

  // ---- Shop setup ----

  @Get("me/shop-setup")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Shop-setup checklist state (per-item completion)" })
  @ApiResponse({ status: 200, description: "Checklist returned" })
  async getShopSetup(@Request() req) {
    return this.usersService.getShopSetup(req.user.userId);
  }

  @Patch("me/business-name")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Update the merchant's business display name" })
  async updateBusinessName(
    @Request() req: { user: { userId: string } },
    @Body() dto: UpdateBusinessNameDto,
  ) {
    return this.usersService.updateBusinessName(req.user.userId, dto);
  }

  @Patch("me/contact")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Save contact details (email, website, socials)" })
  @ApiResponse({ status: 200, description: "Contact details saved" })
  async updateContact(@Request() req, @Body() dto: UpdateContactDto) {
    return this.usersService.updateContact(req.user.userId, dto);
  }

  @Patch("me/fulfillment")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Save how customers get goods/services" })
  @ApiResponse({ status: 200, description: "Fulfilment saved" })
  async updateFulfillment(@Request() req, @Body() dto: UpdateFulfillmentDto) {
    return this.usersService.updateFulfillment(req.user.userId, dto);
  }

  @Patch("me/location")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Save primary location and branch count" })
  @ApiResponse({ status: 200, description: "Location saved" })
  async updateLocation(@Request() req, @Body() dto: UpdateLocationDto) {
    return this.usersService.updateLocation(req.user.userId, dto);
  }

  @Get("me/current-location")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Get the user's current personal location" })
  async getCurrentLocation(@Request() req) {
    return this.currentLocationService.get(req.user.userId);
  }

  @Patch("me/current-location")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Save the user's current personal location" })
  async updateCurrentLocation(
    @Request() req,
    @Body() dto: UpdateCurrentLocationDto,
  ) {
    return this.currentLocationService.update(req.user.userId, dto);
  }

  @Patch("me/employees")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Save employee setup roster draft" })
  @ApiResponse({ status: 200, description: "Employee setup saved" })
  async updateEmployeeSetup(
    @Request() req,
    @Body() dto: UpdateEmployeeSetupDto,
  ) {
    return this.usersService.updateEmployeeSetup(req.user.userId, dto);
  }

  @Patch("me/policies")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Save shop policy choices" })
  @ApiResponse({ status: 200, description: "Shop policies saved" })
  async updateShopPolicies(@Request() req, @Body() dto: UpdateShopPoliciesDto) {
    return this.usersService.updateShopPolicies(req.user.userId, dto);
  }

  @Post("me/policies/custom")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Add a custom shop policy" })
  @ApiResponse({ status: 201, description: "Custom policy added" })
  async addCustomShopPolicy(
    @Request() req,
    @Body() dto: CustomShopPolicyDto,
  ) {
    return this.usersService.addCustomShopPolicy(req.user.userId, dto);
  }

  @Patch("me/policies/custom/:policyId")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Edit a custom shop policy" })
  @ApiResponse({ status: 200, description: "Custom policy saved" })
  async updateCustomShopPolicy(
    @Request() req,
    @Param("policyId") policyId: string,
    @Body() dto: CustomShopPolicyDto,
  ) {
    return this.usersService.updateCustomShopPolicy(
      req.user.userId,
      policyId,
      dto,
    );
  }

  @Delete("me/policies/custom/:policyId")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Delete a custom shop policy" })
  @ApiResponse({ status: 200, description: "Custom policy deleted" })
  async deleteCustomShopPolicy(
    @Request() req,
    @Param("policyId") policyId: string,
  ) {
    return this.usersService.deleteCustomShopPolicy(req.user.userId, policyId);
  }

  @Patch("me/active-hours")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Save opening hours and appointment/reservation settings",
  })
  @ApiResponse({ status: 200, description: "Active hours setup saved" })
  async updateActiveHoursSetup(
    @Request() req,
    @Body() dto: UpdateActiveHoursSetupDto,
  ) {
    return this.usersService.updateActiveHoursSetup(req.user.userId, dto);
  }

  @Post("me/shop/go-live")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({ summary: "Mark the shop live" })
  @ApiResponse({ status: 201, description: "Shop is live" })
  async goLive(@Request() req) {
    return this.usersService.goLive(req.user.userId);
  }

  @Post("me/merchant-setup")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Set up business (merchant onboarding)",
    description:
      "Adds a business to the account: verifies the bank account with Paystack, stores business name and bank details, upgrades the user to merchant, and assigns a merchant slug. Can only be done once.",
  })
  @ApiResponse({
    status: 200,
    description: "Business setup completed successfully",
  })
  @ApiResponse({
    status: 400,
    description:
      "Setup already completed, invalid referral code, or bank verification failed",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async merchantSetup(@Request() req, @Body() dto: SetupProfileDto) {
    return this.usersService.setupProfile(req.user.userId, dto);
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Get user profile",
    description:
      "Retrieves the authenticated user's complete profile information.",
  })
  @ApiResponse({
    status: 200,
    description: "User profile retrieved successfully",
    schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        phoneNumber: { type: "string" },
        phoneCountryCode: { type: "string", example: "+234" },
        fullPhoneNumber: { type: "string", example: "+2348179542786" },
        businessName: { type: "string", nullable: true },
        bankAccounts: {
          type: "array",
          items: {
            type: "object",
            properties: {
              bankName: { type: "string" },
              bankCode: { type: "string" },
              accountNumber: { type: "string" },
              accountName: { type: "string" },
              isPrimary: { type: "boolean" },
            },
          },
        },
        profilePhotoUrl: { type: "string", nullable: true },
        businessImageUrl: { type: "string", nullable: true },
        merchantReferralCode: { type: "string", example: "FSM-7K9NPQ" },
        referralSource: {
          type: "string",
          enum: ["agent", "merchant"],
          nullable: true,
        },
        createdAt: { type: "string", format: "date-time" },
        updatedAt: { type: "string", format: "date-time" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async getProfile(@Request() req) {
    return this.usersService.getUserProfile(req.user.userId);
  }

  @Get("me/qr-kits")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Get user QR kits",
    description:
      "Retrieves all QR kits associated with the authenticated user's account.",
  })
  @ApiResponse({
    status: 200,
    description: "QR kits retrieved successfully",
    schema: {
      type: "object",
      properties: {
        data: {
          type: "array",
          items: {
            type: "object",
            properties: {
              _id: { type: "string" },
              serialNumber: { type: "string" },
              activationStatus: {
                type: "string",
                enum: ["pending", "activated", "deactivated"],
              },
              paymentStatus: {
                type: "string",
                enum: ["pending", "successful", "failed"],
              },
              activationAmount: { type: "number" },
              qrCodeSvgUrl: { type: "string", nullable: true },
              createdAt: { type: "string", format: "date-time" },
              updatedAt: { type: "string", format: "date-time" },
            },
          },
        },
        pagination: {
          type: "object",
          properties: {
            page: { type: "number" },
            limit: { type: "number" },
            total: { type: "number" },
            totalPages: { type: "number" },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async getUserQRKits(@Request() req) {
    return this.usersService.getUserQRKits(req.user.userId);
  }

  @Get("me/qr-kits/:id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Get single QR kit",
    description:
      "Retrieves a specific QR kit by ID that belongs to the authenticated user.",
  })
  @ApiParam({
    name: "id",
    description: "QR Kit ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "QR kit retrieved successfully",
    schema: {
      type: "object",
      properties: {
        _id: { type: "string" },
        serialNumber: { type: "string" },
        activationStatus: {
          type: "string",
          enum: ["pending", "activated", "deactivated"],
        },
        paymentStatus: {
          type: "string",
          enum: ["pending", "successful", "failed"],
        },
        activationAmount: { type: "number" },
        qrCodeSvgUrl: { type: "string", nullable: true },
        createdAt: { type: "string", format: "date-time" },
        updatedAt: { type: "string", format: "date-time" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 404,
    description: "QR kit not found or does not belong to user",
  })
  async getUserQRKit(@Request() req, @Param("id") id: string) {
    return this.usersService.getUserQRKitById(req.user.userId, id);
  }

  @Patch("me/slug")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Update merchant slug",
    description:
      "Updates the merchant slug (6 alphanumeric characters) for direct sharing. Must be unique.",
  })
  @ApiResponse({
    status: 200,
    description: "Merchant slug updated successfully",
    schema: {
      type: "object",
      properties: {
        message: {
          type: "string",
          example: "Merchant slug updated successfully",
        },
        merchantSlug: { type: "string", example: "ABC123" },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Invalid slug format or slug already taken",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async updateMerchantSlug(@Request() req, @Body() dto: UpdateMerchantSlugDto) {
    return this.usersService.updateMerchantSlug(
      req.user.userId,
      dto.merchantSlug,
    );
  }

  @Patch("me/qr-kits/:id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Update QR kit settings",
    description:
      "Allows a merchant to update the custom name and feedback preference of their QR kit.",
  })
  @ApiParam({
    name: "id",
    description: "QR Kit ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "QR kit updated successfully",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized",
  })
  @ApiResponse({
    status: 404,
    description: "QR kit not found",
  })
  async updateQRKit(
    @Request() req,
    @Param("id") id: string,
    @Body() dto: UpdateQRKitDto,
  ) {
    return this.usersService.updateUserQRKit(req.user.userId, id, dto);
  }

  @Get("me/saved-cards")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Get saved cards",
    description:
      "Retrieves tokenized cards saved by the customer for 1-tap checkout.",
  })
  @ApiResponse({
    status: 200,
    description: "List of saved cards retrieved successfully",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized",
  })
  async getSavedCards(@Request() req) {
    return this.usersService.getSavedCards(req.user.userId);
  }

  @Delete("me/saved-cards/:cardId")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("JWT-auth")
  @ApiOperation({
    summary: "Delete saved card",
    description: "Removes a tokenized card from the customer's account.",
  })
  @ApiParam({
    name: "cardId",
    description: "The unique ID of the saved card",
  })
  @ApiResponse({
    status: 200,
    description: "Card removed successfully",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized",
  })
  @ApiResponse({
    status: 404,
    description: "Card not found",
  })
  async deleteSavedCard(@Request() req, @Param("cardId") cardId: string) {
    return this.usersService.deleteSavedCard(req.user.userId, cardId);
  }
}
