import type { User } from '../auth/interface'

export interface BankAccount {
  bankName: string
  bankCode: string
  accountNumber: string
  accountName: string
  isPrimary: boolean
  isEnabled?: boolean
  createdAt?: string
  updatedAt?: string
}

export interface UserProfile extends User {
  bankAccounts: BankAccount[]
  merchantSlug?: string
  availableKitEntitlements?: number
  createdAt: string
  updatedAt: string
}

export interface CurrentLocation {
  latitude: number
  longitude: number
  accuracyMeters: number | null
  capturedAt: string | null
  label: string
  placeId: string
  attribution: 'Google Maps'
}

export interface CurrentLocationResponse {
  location: CurrentLocation | null
}

export interface UpdateCurrentLocationPayload {
  latitude: number
  longitude: number
  accuracyMeters?: number
}

export interface QRKitActivationResponse {
  message: string
  serialNumber: string
  activationAmount: number
  qrKitId: string
  authorizationUrl?: string
  reference?: string
  isAutoActivated?: boolean
}

export interface SerialCheckResponse {
  status: 'available' | 'already_bound' | 'not_found'
  serialNumber: string
  reservedForMerchantId?: string
}

export interface PaymentVerificationResponse {
  message: string
  serialNumber: string
  merchantId: string
  alreadyActivated: boolean
}

export interface FavoriteMerchant {
  id: string
  businessName?: string
  merchantSlug?: string
  businessImageUrl?: string
  businessIndustry?: string
  placeType?: string
}

export interface FavoriteMerchantsResponse {
  favorites: FavoriteMerchant[]
}

export interface UpdateProfilePhotoResponse {
  message: string
  profilePhotoUrl: string
}

export interface UpdateBusinessImageResponse {
  message: string
  businessImageUrl: string
}

export interface UpdateProfileBannerResponse {
  message: string
  profileBannerUrl: string
}
