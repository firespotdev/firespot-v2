export interface ShopSocialLinks {
  instagram?: string
  facebook?: string
  whatsapp?: string
  tiktok?: string
  x?: string
}

export interface ShopFulfillment {
  walkIn?: boolean
  reservations?: boolean
  homeService?: boolean
  delivery?: boolean
}

export interface ShopMainAddress {
  state?: string
  city?: string
  address?: string
  insideMarket?: boolean
  market?: string
  shoppingComplex?: string
  shopNumber?: string
  landmark?: string
}

export interface ShopLocationPoint {
  type: 'Point'
  coordinates: [number, number]
}

export type ShopDay = 'SUN' | 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT'

export interface ShopDaySchedule {
  day: ShopDay
  enabled: boolean
  opensAt?: string
  closesAt?: string
  closesNextDay: boolean
}

export interface EmployeeSetup {
  employeeCount: number
  staff: Array<{
    name: string
    phoneNumber: string
    source: 'contacts' | 'manual'
    /** What they do, e.g. Stylist. */
    role?: string
    takesBookings?: boolean
  }>
  configuredAt?: string
}

export type StandardShopPolicy =
  | 'returns'
  | 'exchanges'
  | 'cancellations'
  | 'refunds'

/** A merchant-written policy shown on their Shop page. */
export interface CustomShopPolicy {
  _id: string
  title: string
  details: string
  appliesWithinDays: number
}

export interface ShopPolicies {
  returns: boolean
  exchanges: boolean
  cancellations: boolean
  refunds: boolean
  /** Days after purchase each policy that's on applies for. */
  appliesWithinDays?: Partial<Record<StandardShopPolicy, number>>
  customPolicies?: CustomShopPolicy[]
  configuredAt?: string
}

/** How a shop takes bookings. */
export interface AppointmentAndReservation {
  bookingType: 'SPACE' | 'APPOINTMENT'
  bookableHours: {
    days: ShopDaySchedule[]
  }
  capacity: {
    guestsAtOnce?: number
    largestGroup?: number
    customersAtOnce?: number
  }
  instantConfirmation: boolean
  freeCancellations: boolean
  deposit: {
    amount: number
    depositType: 'FIXED' | 'PERCENTAGE'
  }
  freeCancellationHours?: number
  attendanceMode?: AttendanceMode
}

/** Who looks after a booking. The first three need PRO MAX. */
export type AttendanceMode =
  | 'CUSTOMER_PICKS'
  | 'SHOP_ASSIGNS'
  | 'WHOEVER_FREE'
  | 'UNASSIGNED'
  | 'JUST_ME'

export interface ActiveHoursSetup {
  openingHours: {
    useDifferentTimes: boolean
    timezone: string
    days: ShopDaySchedule[]
  }
  /** Absent for shops that don't take bookings. */
  appointmentAndReservation?: AppointmentAndReservation
  configuredAt?: string
}

export interface User {
  id: string
  phoneNumber: string
  phoneCountryCode?: string
  fullPhoneNumber: string
  fullName?: string
  role?: 'merchant' | 'customer'
  businessName?: string
  businessIndustry?: string
  placeType?: string
  businessDescription?: string
  // Shop setup fields (prefill the setup forms)
  businessEmail?: string | null
  website?: string | null
  socialLinks?: ShopSocialLinks | null
  fulfillment?: ShopFulfillment | null
  mainAddress?: ShopMainAddress | null
  mainLocation?: ShopLocationPoint | null
  mainLocationAccuracyMeters?: number | null
  mainLocationCapturedAt?: string | null
  personalLocation?: ShopLocationPoint | null
  personalLocationAccuracyMeters?: number | null
  personalLocationCapturedAt?: string | null
  branchCount?: number | null
  employeeSetup?: EmployeeSetup | null
  shopPolicies?: ShopPolicies | null
  activeHoursSetup?: ActiveHoursSetup | null
  shopIsLive?: boolean
  bankName?: string
  accountNumber?: string
  accountName?: string
  businessImageUrl?: string
  profilePhotoUrl?: string
  profileBannerUrl?: string
  referralCode?: string
  merchantReferralCode?: string
  referralSource?: 'agent' | 'merchant' | null
  merchantSlug?: string
  // Merchant plan + verification state
  planTier?: 'LITE' | 'PRO' | 'PROMAX' | null
  planStatus?: 'none' | 'paid' | 'verifying' | 'verified' | 'failed'
  nextKycStep?: 'bvn' | 'nin' | 'cac' | null
  verificationLevel?: 'PRO' | 'PROMAX' | null
  /** Null while lapsed — bind badges to this, not verificationLevel. */
  effectiveVerificationLevel?: 'PRO' | 'PROMAX' | null
  planCurrentPeriodEnd?: string | null
  planGraceUntil?: string | null
  effectiveTier?: 'LITE' | 'PRO' | 'PROMAX' | null
  canCollect?: boolean
  collectBlockedReason?: 'no_plan' | 'kyc_incomplete' | null
  hasPayoutAccount?: boolean
  savedCardsCheckoutEnabled?: boolean
  paystackCollectionEnabled?: boolean
  bankTransferEnabled?: boolean
  paystackCollectionChannels?: string[]
  isLapsed?: boolean
  savedCards?: Array<{
    id: string
    brand: string
    last4: string
    expMonth?: string
    expYear?: string
    bank?: string
    cardType?: string
    createdAt?: string
    lastUsedAt?: string
  }>
  /**
   * Set on each OTP verification. The upgrade prompt keys its dismissal to
   * this so it stays hidden across reloads but re-surfaces on the next login.
   */
  lastLoginAt?: string
}

export interface RequestOtpPayload {
  phoneNumber: string
  phoneCountryCode: string
}

export interface RequestOtpResponse {
  success: boolean
  message: string
  expiresIn: number
  cooldownSeconds: number
}

export interface LoginResponse {
  success: boolean
  message: string
  expiresIn: number
  cooldownSeconds: number
}

export interface SignupResponse {
  success: boolean
  message: string
  expiresIn: number
  cooldownSeconds: number
}

export interface VerifyOtpResponse {
  accessToken: string
  isNewUser: boolean
  onboardingCompleted: boolean
  user: User
}

export interface LoginPayload {
  phoneNumber: string
  phoneCountryCode: string
}

export interface SignupPayload {
  phoneNumber: string
  phoneCountryCode: string
  bankName: string
  bankCode: string
  accountNumber: string
  referralCode?: string
  merchantReferralCode?: string
}

export interface VerifyOtpPayload {
  phoneNumber: string
  otpCode: string
  phoneCountryCode?: string
}

export interface UpdateProfilePayload {
  fullName: string
}

export interface UpdateProfileResponse {
  message: string
  user: User
}

export interface MerchantSetupPayload {
  businessName: string
  industry: string
  description: string
  bankName: string
  bankCode: string
  accountNumber: string
  referralCode?: string
  merchantReferralCode?: string
}

export interface MerchantSetupResponse {
  message: string
  user: User
}
