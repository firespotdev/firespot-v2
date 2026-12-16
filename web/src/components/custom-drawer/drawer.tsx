'use client'

import { PaymentAuthDrawer } from './payment-auth-drawer'

import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import {
  Drawer as DrawerPrimitive,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import {
  useDrawerStore,
  type DrawerConfig,
  type DrawerContentType,
  type DrawerDirection,
} from '@/services/drawer'
import { BankDrawer, BankDrawerHeaderLeft } from './bank-drawer'
import { ProfileMenuDrawer } from './profile-menu-drawer'
import { PersonalProfileMenuDrawer } from './personal-profile-menu-drawer'
import { SelectBankDrawer, SelectBankHeaderLeft } from './select-bank-drawer'
import { SavedCardsDrawer, SavedCardsHeaderLeft } from './saved-cards-drawer'
import { OngoingSalesDrawer } from './ongoing-sales-drawer'
import { BankTransferDrawer } from './bank-transfer-drawer'
import { ShareTransferDrawer } from './share-transfer-drawer'
import { ProfileShareDrawer } from './profile-share-drawer'
import { RecommendBusinessDrawer } from './recommend-business-drawer'
import { RecommendBusinessSmsDrawer } from './recommend-business-sms-drawer'
import { ReceiptDrawer } from './receipt-drawer'
import { DateRangeFilterDrawer } from './date-range-filter-drawer'
import { GetStatementDrawer } from './get-statement-drawer'
import { PaymentMethodDrawer } from './payment-method-drawer'
import { RecordSuccessDrawer } from './record-success-drawer'
import { ObtainKitDrawer } from './obtain-kit-drawer'
import { CheckoutDrawer } from './checkout-drawer'
import { CurrentSaleDrawer } from './current-sale-drawer'
import { TransactionDetailsDrawer } from './transaction-details-drawer'
import { ConfirmCancelDrawer } from './confirm-cancel-drawer'
import { VariantSelectorDrawer } from './variant-selector-drawer'
import { SplitPaymentDrawer } from './split-payment-drawer'
import { CustomerSelectDrawer } from './customer-select-drawer'
import { CollectPaymentDrawer } from './collect-drawer'
import { TransactionOptionsDrawer } from './transaction-options-drawer'
import { ConfirmArchiveDrawer } from './confirm-archive-drawer'
import { SendReminderDrawer } from './send-reminder-drawer'
import { RepaymentSummaryDrawer } from './repayment-summary-drawer'
import { RepaymentSuccessDrawer } from './repayment-success-drawer'
import { AddCustomerDrawer } from './add-customer-drawer'
import { CustomerSortDrawer } from './customer-sort-drawer'
import { AccountSwitchDrawer } from './account-switch-drawer'
import { SaleReceiptDrawer } from './sale-receipt-drawer'
import { ActivityDetailsDrawer } from './activity-details-drawer'
import { ActivityOptionsDrawer } from './activity-options-drawer'
import { ReportCategoryDrawer } from './report-category-drawer'
import { CustomerActionsDrawer } from './customer-actions-drawer'
import { VerifyIdentityDrawer } from './verify-identity-drawer'
import { PlanCheckoutDrawer } from './plan-checkout-drawer'
import { CancelPlanDrawer } from './cancel-plan-drawer'
import { SaleItemsDrawer } from './sale-items-drawer'
import { DayTimeEditorDrawer } from './day-time-editor-drawer'
import { ActiveHoursBookingDrawer } from './active-hours-booking-drawer'
import { BusinessIntroDrawer } from './business-intro-drawer'
import { RecordSaleDrawer } from './record-sale-drawer'
import { NewExpenseDrawer } from './new-expense-drawer'
import { ExpenseCheckoutDrawer } from './expense-checkout-drawer'
import { SupplierSelectDrawer } from './supplier-select-drawer'
import { AddSupplierDrawer } from './add-supplier-drawer'
import { ExpenseReceiptDrawer } from './expense-receipt-drawer'
import { ExpenseOptionsDrawer } from './expense-options-drawer'
import { CustomerOptionsDrawer } from './customer-options-drawer'
import { ChatOptionsDrawer } from './chat-options-drawer'
import { OrderRulesDrawer } from './order-rules-drawer'
import { WhoDeliveringDrawer } from '@/components/orders/shop/drawers/who-delivering-drawer'
import { AddRiderDrawer } from '@/components/orders/shop/drawers/add-rider-drawer'
import { OrderFeesDrawer } from '@/components/orders/shop/drawers/order-fees-drawer'
import { TrackingNoteDrawer } from '@/components/orders/shop/drawers/tracking-note-drawer'
import { CancelOrderDrawer } from '@/components/orders/shop/drawers/cancel-order-drawer'
import { ReviewSelectionDrawer } from '@/components/orders/shop/drawers/review-selection-drawer'
import { DisputeReplyDrawer } from '@/components/orders/shop/drawers/dispute-reply-drawer'
import { RefundOrderDrawer } from '@/components/orders/shop/drawers/refund-order-drawer'
import { ShopOrderOptionsDrawer } from '@/components/orders/shop/drawers/shop-order-options-drawer'
import { MyOrderOptionsDrawer } from '@/components/orders/customer/drawers/my-order-options-drawer'
import { MyOrderCancelDrawer } from '@/components/orders/customer/drawers/my-order-cancel-drawer'
import { DeclineBookingDrawer } from '@/components/bookings/shop/decline-booking-drawer'
import { SendQuoteDrawer } from '@/components/bookings/shop/send-quote-drawer'
import { SuggestTimeDrawer } from '@/components/bookings/shop/suggest-time-drawer'
import { BookingFeesDrawer } from '@/components/bookings/shop/booking-fees-drawer'
import { AttendeeDrawer } from '@/components/bookings/shop/check-in/attendee-drawer'
import { CollectBalanceDrawer } from '@/components/bookings/shop/collect-balance-drawer'
import { BookingOptionsDrawer } from '@/components/bookings/shop/booking-options-drawer'
import { CancelBookingDrawer } from '@/components/bookings/shop/cancel-booking-drawer'
import { RefundDepositDrawer } from '@/components/bookings/shop/refund-deposit-drawer'
import { AssignDrawer } from '@/components/bookings/shop/assign-drawer'
import {
  CalendarStatusDrawer,
  CalendarTeamDrawer,
} from '@/components/bookings/calendar/calendar-filter-drawers'
import { PickDateDrawer } from '@/components/bookings/calendar/pick-date-drawer'
import { CreateBookingDrawer } from '@/components/bookings/create/create-booking-drawer'
import { BlockTimeDrawer } from '@/components/bookings/calendar/block-time-drawer'
import { MyBookingOptionsDrawer } from '@/components/bookings/customer/my-booking-options-drawer'
import { ChangeTimeDrawer } from '@/components/bookings/customer/change-time-drawer'
import { CancelMyBookingDrawer } from '@/components/bookings/customer/cancel-my-booking-drawer'
import { AnswerTimeDrawer } from '@/components/bookings/customer/answer-time-drawer'
import { MyOrderChangeDrawer } from '@/components/orders/customer/drawers/my-order-change-drawer'
import { SpotFormDrawer } from './spot-form-drawer'
import { ExpenseRepaymentDrawer } from './expense-repayment-drawer'
import { RecordRepaymentDrawer } from './record-repayment-drawer'
import { OutstandingDrawer } from './outstanding-drawer'
import { OwingCustomersDrawer } from './owing-customers-drawer'
import { ArchiveOutstandingDrawer } from './archive-outstanding-drawer'
import { RailPickerDrawer } from './rail-picker-drawer'
import { ChannelPickerDrawer } from './channel-picker-drawer'
import { CatalogueActionsDrawer } from './catalogue-actions-drawer'
import { AddProductDrawer } from './add-product-drawer'
import { CategoryFormDrawer } from './category-form-drawer'
import { CategoryOptionsDrawer } from './category-options-drawer'
import { DeleteCategoryDrawer } from './delete-category-drawer'
import { ArchiveProductDrawer } from './archive-product-drawer'
import { ProductOptionEditorDrawer } from './product-option-editor-drawer'
import { PayCatalogueDrawer } from './pay-catalogue-drawer'
import { PayCurrentPurchaseDrawer } from './pay-current-purchase-drawer'
import { OrderSummaryDrawer } from './order-summary-drawer'
import { CheckoutFulfilmentDrawer } from '@/components/orders/checkout/checkout-fulfilment-drawer'
import { CreateOrderDrawer } from '@/components/orders/create/create-order-drawer'
import { UnconfirmedDetailsDrawer } from './unconfirmed-details-drawer'
import { PaymentMethodsActiveDrawer } from './payment-methods-active-drawer'
import { MultiplePaymentOptionsDrawer } from './multiple-payment-options-drawer'
import { PostComposerDrawer } from '@/components/posts/post-composer-drawer'
import { PostProductPickerDrawer } from '@/components/posts/post-product-picker-drawer'
import { LocationsContent } from '@/components/personal/business/locations-content'
import { ItemReviewsDrawer } from '@/components/personal/business/item-reviews-drawer'
import { ItemSearchDrawer } from '@/components/personal/business/item-search-drawer'
import { OptionsDrawer } from '@/components/personal/business/options-drawer'

// Configuration for each drawer type
const DRAWER_CONFIG: Record<
  DrawerContentType,
  {
    title: string
    direction?: DrawerDirection
    HeaderLeft?: React.ElementType
    Content: React.ElementType
    fullScreen?: boolean
    noHeader?: boolean
    hideHandle?: boolean
    dismissible?: boolean
    /** Extra classes for DrawerContent, e.g. an explicit sheet height. */
    contentClassName?: string
    /** Play vaul's slide-out before unmounting. See CustomDrawer. */
    animateOnClose?: boolean
  }
> = {
  'payment-auth': {
    title: 'Enter phone number to continue',
    direction: 'bottom',
    Content: PaymentAuthDrawer,
    noHeader: true,
    dismissible: true,
    contentClassName: 'bg-white overflow-hidden',
  },
  'payment-verify': { title: '', direction: 'right', Content: PaymentAuthDrawer, noHeader: true, fullScreen: true, hideHandle: true, dismissible: false },
  'bank-accounts': {
    title: 'Bank accounts',
    HeaderLeft: BankDrawerHeaderLeft,
    Content: BankDrawer,
  },
  'profile-menu': {
    title: '',
    direction: 'left',
    fullScreen: true,
    Content: ProfileMenuDrawer,
  },
  'personal-profile-menu': {
    title: '',
    direction: 'left',
    fullScreen: true,
    Content: PersonalProfileMenuDrawer,
  },
  'select-bank': {
    title: 'Transfer to',
    direction: 'bottom',
    HeaderLeft: SelectBankHeaderLeft,
    Content: SelectBankDrawer,
  },
  'saved-cards': {
    title: 'Saved cards',
    direction: 'bottom',
    HeaderLeft: SavedCardsHeaderLeft,
    Content: SavedCardsDrawer,
  },
  'ongoing-sales': {
    title: 'Ongoing sales',
    direction: 'left',
    Content: OngoingSalesDrawer,
    noHeader: true,
    dismissible: true,
  },
  'bank-transfer': {
    title: 'Send with bank app',
    direction: 'bottom',
    Content: BankTransferDrawer,
  },
  'share-transfer': {
    title: '',
    direction: 'bottom',
    Content: ShareTransferDrawer,
    fullScreen: true,
    noHeader: true,
    dismissible: true,
  },
  'profile-share': {
    title: '',
    direction: 'bottom',
    Content: ProfileShareDrawer,
    fullScreen: true,
    noHeader: true,
    dismissible: true,
  },
  'recommend-business': {
    title: '',
    direction: 'right',
    Content: RecommendBusinessDrawer,
    fullScreen: true,
    noHeader: true,
    hideHandle: true,
  },
  'recommend-business-sms': {
    title: '',
    direction: 'bottom',
    Content: RecommendBusinessSmsDrawer,
    noHeader: true,
  },
  'day-time-editor': {
    title: '',
    direction: 'bottom',
    Content: DayTimeEditorDrawer,
    noHeader: true,
  },
  'active-hours-booking': {
    title: '',
    direction: 'bottom',
    Content: ActiveHoursBookingDrawer,
    fullScreen: true,
    noHeader: true,
  },
  receipt: {
    title: 'Receipt',
    direction: 'right',
    fullScreen: true,
    Content: ReceiptDrawer,
  },
  'date-range-filter': {
    title: 'Filter',
    direction: 'bottom',
    Content: DateRangeFilterDrawer,
  },
  'get-statement': {
    title: '',
    direction: 'bottom',
    Content: GetStatementDrawer,
    noHeader: true,
    hideHandle: true,
    dismissible: true,
  },
  'customer-sort': {
    title: 'Sort by',
    direction: 'bottom',
    Content: CustomerSortDrawer,
  },
  'payment-method': {
    title: '',
    Content: PaymentMethodDrawer,
    noHeader: true,
    fullScreen: true,
  },
  'record-success': {
    title: '',
    Content: RecordSuccessDrawer,
    noHeader: true,
    fullScreen: true,
    direction: 'right',
    hideHandle: true,
  },
  'obtain-kit': {
    title: '',
    Content: ObtainKitDrawer,
    noHeader: true,
    fullScreen: true,
    hideHandle: true,
  },
  'transaction-details': {
    title: '',
    Content: TransactionDetailsDrawer,
    noHeader: true,
    fullScreen: true,
    hideHandle: true,
    direction: 'right',
  },
  'sale-receipt': {
    title: '',
    Content: SaleReceiptDrawer,
    noHeader: true,
    fullScreen: true,
    hideHandle: true,
    direction: 'right',
  },
  'activity-details': {
    title: '',
    Content: ActivityDetailsDrawer,
    noHeader: true,
    fullScreen: true,
    hideHandle: true,
    direction: 'right',
  },
  'activity-options': {
    title: '',
    Content: ActivityOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'report-category': {
    title: '',
    Content: ReportCategoryDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'customer-actions': {
    title: '',
    Content: CustomerActionsDrawer,
    noHeader: true,
    direction: 'bottom',
    contentClassName: 'bg-white',
  },
  'verify-identity': {
    title: '',
    Content: VerifyIdentityDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'plan-checkout': {
    title: '',
    Content: PlanCheckoutDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'cancel-plan': {
    title: '',
    Content: CancelPlanDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'business-intro': {
    title: '',
    Content: BusinessIntroDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: true,
    dismissible: true,
  },
  'new-expense': {
    title: 'New expense',
    Content: NewExpenseDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: true,
    hideHandle: true,
    // The keypad must not be read as swipe-to-dismiss.
    dismissible: false,
    contentClassName:
      'h-dvh data-[vaul-drawer-direction=bottom]:max-h-dvh rounded-t-none',
    animateOnClose: true,
  },
  'expense-checkout': {
    title: 'Expense summary',
    Content: ExpenseCheckoutDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'supplier-select': {
    title: 'Who did you pay?',
    Content: SupplierSelectDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'add-supplier': {
    title: 'Add new supplier',
    Content: AddSupplierDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'expense-receipt': {
    title: 'Expense details',
    Content: ExpenseReceiptDrawer,
    noHeader: true,
    fullScreen: true,
    hideHandle: true,
    direction: 'right',
  },
  'who-delivering': {
    title: 'Who’s delivering?',
    Content: WhoDeliveringDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'add-delivery-rider': {
    title: 'Add new delivery rider',
    Content: AddRiderDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'order-fees': {
    title: 'Fees and payouts',
    Content: OrderFeesDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'order-tracking-note': {
    title: 'Tracking info',
    Content: TrackingNoteDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'order-cancel': {
    title: 'Why are you cancelling?',
    Content: CancelOrderDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'order-review-selection': {
    title: 'Review selection',
    Content: ReviewSelectionDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'order-refund': {
    title: 'Refund',
    Content: RefundOrderDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'dispute-reply': {
    title: 'Reply with proof',
    Content: DisputeReplyDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'shop-order-options': {
    title: 'Select an option',
    Content: ShopOrderOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'my-order-options': {
    title: 'Select an option',
    Content: MyOrderOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'my-order-cancel': {
    title: 'Cancel this order?',
    Content: MyOrderCancelDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'my-order-change': {
    title: 'Order changed',
    Content: MyOrderChangeDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'order-rules': {
    title: 'Order rules',
    Content: OrderRulesDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'spot-form': {
    title: 'Add a spot',
    Content: SpotFormDrawer,
    noHeader: true,
    direction: 'bottom',
    // Grows to fit the market fields when that switch is turned on.
    contentClassName: 'data-[vaul-drawer-direction=bottom]:max-h-[93dvh]',
  },
  'customer-options': {
    title: '',
    Content: CustomerOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'chat-options': {
    title: '',
    Content: ChatOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'expense-options': {
    title: '',
    Content: ExpenseOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'expense-repayment': {
    title: 'Record repayment',
    Content: ExpenseRepaymentDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'booking-decline': {
    title: 'Why are you declining?',
    Content: DeclineBookingDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'booking-send-quote': {
    title: 'Send quote',
    Content: SendQuoteDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'booking-suggest-time': {
    title: 'Suggest another time',
    Content: SuggestTimeDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'booking-attendee': {
    title: 'Who’s attending?',
    Content: AttendeeDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'booking-collect': {
    title: 'Collect balance',
    Content: CollectBalanceDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'booking-options': {
    title: 'Select an option',
    Content: BookingOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'booking-cancel': {
    title: 'Why are you cancelling?',
    Content: CancelBookingDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'booking-refund': {
    title: 'Refund the deposit',
    Content: RefundDepositDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'calendar-team': {
    title: 'Team',
    Content: CalendarTeamDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'calendar-status': {
    title: 'Status',
    Content: CalendarStatusDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'calendar-pick-date': {
    title: 'Pick a date',
    Content: PickDateDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'calendar-block-time': {
    title: 'Block time',
    Content: BlockTimeDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'booking-assign': {
    title: 'Who’s doing this?',
    Content: AssignDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'booking-my-options': {
    title: 'Select an option',
    Content: MyBookingOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'booking-change-time': {
    title: 'Change the time',
    Content: ChangeTimeDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-white',
  },
  'booking-my-cancel': {
    title: 'Cancel this booking?',
    Content: CancelMyBookingDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-white',
  },
  'booking-fees': {
    title: 'Fees and payouts',
    Content: BookingFeesDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'booking-answer-time': {
    title: 'The shop suggested a new time',
    Content: AnswerTimeDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'record-sale': {
    title: '',
    Content: RecordSaleDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: true,
    hideHandle: true,
    // The keypad and product list must not be read as swipe-to-dismiss.
    dismissible: false,
    // Full height, squared off — it covers the screen rather than sitting on it.
    contentClassName:
      'h-dvh data-[vaul-drawer-direction=bottom]:max-h-dvh rounded-t-none',
    // The sheet should visibly slide back down when dismissed.
    animateOnClose: true,
  },
  outstanding: {
    title: 'Outstanding',
    Content: OutstandingDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: true,
    hideHandle: true,
    // Its lists scroll; leaving is through its own back button.
    dismissible: false,
    contentClassName:
      'h-dvh data-[vaul-drawer-direction=bottom]:max-h-dvh rounded-t-none',
    animateOnClose: true,
  },
  'owing-customers': {
    title: '',
    Content: OwingCustomersDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'archive-outstanding': {
    title: '',
    Content: ArchiveOutstandingDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'record-repayment': {
    title: 'Record repayment',
    Content: RecordRepaymentDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: true,
    hideHandle: true,
    // The keypad must not be read as swipe-to-dismiss.
    dismissible: false,
    contentClassName:
      'h-dvh data-[vaul-drawer-direction=bottom]:max-h-dvh rounded-t-none',
    animateOnClose: true,
  },
  'rail-picker': {
    title: 'Change payment method',
    direction: 'bottom',
    Content: RailPickerDrawer,
    fullScreen: true,
  },
  'channel-picker': {
    title: 'How would you like to pay?',
    direction: 'bottom',
    fullScreen: true,
    Content: ChannelPickerDrawer,
    noHeader: true,
    hideHandle: true,
    dismissible: false,
    contentClassName:
      'h-dvh overflow-hidden bg-white data-[vaul-drawer-direction=bottom]:max-h-dvh rounded-t-none',
  },
  'sale-items': {
    title: '',
    Content: SaleItemsDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  checkout: {
    title: '',
    Content: CheckoutDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'checkout-sale': {
    title: '',
    Content: CurrentSaleDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'confirm-cancel': {
    title: '',
    Content: ConfirmCancelDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'variant-selector': {
    title: '',
    Content: VariantSelectorDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'split-payment': {
    title: '',
    Content: SplitPaymentDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'customer-select': {
    title: '',
    Content: CustomerSelectDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'collect-payment': {
    title: '',
    Content: CollectPaymentDrawer,
    noHeader: true,
    direction: 'right',
    fullScreen: true,
    hideHandle: true,
  },
  'transaction-options': {
    title: '',
    Content: TransactionOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'confirm-archive': {
    title: '',
    Content: ConfirmArchiveDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'send-reminder': {
    title: '',
    Content: SendReminderDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'repayment-summary': {
    title: '',
    Content: RepaymentSummaryDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'repayment-success': {
    title: '',
    Content: RepaymentSuccessDrawer,
    noHeader: true,
    direction: 'right',
    fullScreen: true,
    hideHandle: true,
  },
  'add-customer': {
    title: '',
    Content: AddCustomerDrawer,
    noHeader: true,
    direction: 'bottom',
  },
  'account-switch': {
    title: '',
    Content: AccountSwitchDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
  },
  'catalogue-actions': {
    title: '',
    Content: CatalogueActionsDrawer,
    noHeader: true,
    direction: 'bottom',
    contentClassName: 'bg-[#F7F8FA]',
  },
  'add-product': {
    title: '',
    Content: AddProductDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: true,
    hideHandle: true,
    dismissible: false,
    contentClassName:
      'h-dvh bg-white data-[vaul-drawer-direction=bottom]:max-h-dvh rounded-t-none',
  },
  'category-form': {
    title: '',
    Content: CategoryFormDrawer,
    noHeader: true,
    direction: 'bottom',
    contentClassName: 'bg-white',
  },
  'category-options': {
    title: '',
    Content: CategoryOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
    contentClassName: 'bg-white',
  },
  'delete-category': {
    title: '',
    Content: DeleteCategoryDrawer,
    noHeader: true,
    direction: 'bottom',
    contentClassName: 'bg-white',
  },
  'archive-product': {
    title: '',
    Content: ArchiveProductDrawer,
    noHeader: true,
    direction: 'bottom',
    contentClassName: 'bg-white',
  },
  'product-option-editor': {
    title: '',
    Content: ProductOptionEditorDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: true,
    hideHandle: true,
    dismissible: false,
    contentClassName:
      'h-dvh bg-white data-[vaul-drawer-direction=bottom]:max-h-dvh rounded-t-none',
  },
  'pay-catalogue': {
    title: 'Select products',
    Content: PayCatalogueDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: false,
    // Square top corners; the bottom-sheet rounding is direction-scoped, so the
    // override needs the same scope to win.
    contentClassName:
      'overflow-hidden bg-white rounded-t-none data-[vaul-drawer-direction=bottom]:max-h-dvh data-[vaul-drawer-direction=bottom]:rounded-t-none',
  },
  'order-summary': {
    title: 'Your order',
    Content: OrderSummaryDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'overflow-hidden bg-white',
  },
  'create-booking': {
    title: 'Create booking',
    Content: CreateBookingDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'overflow-hidden bg-white',
  },
  'create-order': {
    title: 'Create order',
    Content: CreateOrderDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'overflow-hidden bg-white',
  },
  'checkout-fulfilment': {
    title: 'Delivery or pickup',
    Content: CheckoutFulfilmentDrawer,
    noHeader: true,
    direction: 'bottom',
    dismissible: true,
    contentClassName: 'overflow-hidden bg-white',
  },
  'pay-current-purchase': {
    title: 'Current purchase',
    Content: PayCurrentPurchaseDrawer,
    noHeader: true,
    direction: 'bottom',
    contentClassName: 'overflow-hidden bg-white',
  },
  'unconfirmed-details': {
    title: '',
    Content: UnconfirmedDetailsDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: false,
    contentClassName:
      'overflow-hidden bg-white data-[vaul-drawer-direction=bottom]:max-h-[93dvh]',
  },
  'payment-methods-active': {
    title: '',
    Content: PaymentMethodsActiveDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: false,
    contentClassName: 'bg-[#F4F6F8]',
    dismissible: true,
  },
  'multiple-payment-options': {
    title: '',
    Content: MultiplePaymentOptionsDrawer,
    noHeader: true,
    direction: 'bottom',
    fullScreen: false,
    contentClassName: 'bg-[#F4F6F8]',
    dismissible: true,
  },
  'post-composer': {
    title: 'Posts',
    Content: PostComposerDrawer,
    noHeader: true,
    fullScreen: true,
    hideHandle: true,
    dismissible: false,
    contentClassName:
      'h-dvh bg-white data-[vaul-drawer-direction=bottom]:max-h-dvh rounded-t-none',
  },
  'post-product-select': {
    title: 'Select items',
    Content: PostProductPickerDrawer,
    noHeader: true,
    dismissible: false,
    contentClassName: 'h-[80dvh] overflow-hidden bg-white',
  },
  'business-locations': {
    title: '',
    Content: LocationsContent,
    noHeader: true,
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'item-search': {
    title: '',
    Content: ItemSearchDrawer,
    direction: 'bottom',
    fullScreen: true,
    noHeader: true,
    hideHandle: true,
    dismissible: false,
    // The base sheet rounds and borders the top only for bottom sheets, so the
    // overrides need the same direction scope to win.
    contentClassName:
      'h-dvh overflow-hidden bg-white data-[vaul-drawer-direction=bottom]:max-h-dvh data-[vaul-drawer-direction=bottom]:rounded-t-none data-[vaul-drawer-direction=bottom]:border-t-0',
  },
  'item-reviews': {
    title: '',
    Content: ItemReviewsDrawer,
    noHeader: true,
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  'business-options': {
    title: '',
    Content: OptionsDrawer,
    noHeader: true,
    dismissible: true,
    contentClassName: 'bg-[#F4F6F8]',
  },
  custom: {
    title: '',
    Content: () => null,
  },
}

/** Matches vaul's default close transition. */
const EXIT_ANIMATION_MS = 500

export function CustomDrawer() {
  const { configs } = useDrawerStore()
  const [exitingConfig, setExitingConfig] = useState<DrawerConfig | null>(null)

  useEffect(() => {
    if (!exitingConfig) return
    const timeout = window.setTimeout(() => {
      const store = useDrawerStore.getState()
      if (store.configs.includes(exitingConfig)) {
        store.closeDrawer(exitingConfig.type)
      }
      setExitingConfig(null)
    }, EXIT_ANIMATION_MS)

    return () => window.clearTimeout(timeout)
  }, [exitingConfig])

  if (configs.length === 0) return null

  const renderDrawer = (index: number): React.ReactNode => {
    if (index >= configs.length) return null

    const config = configs[index]
    const drawerConfig = DRAWER_CONFIG[config.type]
    if (!drawerConfig) return null

    const {
      title,
      HeaderLeft,
      Content,
      direction,
      fullScreen,
      noHeader,
      hideHandle,
      dismissible: defaultDismissible = false,
      contentClassName,
      animateOnClose,
    } = drawerConfig
    const drawerDirection = config.direction || direction || 'bottom'
    const dismissible = config.dismissible ?? defaultDismissible
    const isOpen = exitingConfig !== config
    // Drawers never show stacked: the one underneath waits, hidden, for its
    // child's back or close to bring it back.
    const child = configs[index + 1]
    const covered = Boolean(child) && exitingConfig !== child

    const handleClose = () => {
      if (config.type === 'payment-auth' || config.type === 'payment-verify') {
        (config.props?.onCancel as (() => void) | undefined)?.()
      }
      if (animateOnClose) {
        setExitingConfig(config)
        return
      }
      useDrawerStore.getState().closeDrawer(config.type)
    }

    const nextDrawer = renderDrawer(index + 1)

    // For full screen left/right drawers, render content directly without header
    if (
      fullScreen &&
      (drawerDirection === 'left' || drawerDirection === 'right')
    ) {
      return (
        <DrawerPrimitive
          key={`${config.type}-${index}`}
          open={isOpen}
          onOpenChange={(open) => {
            if (!open && index === configs.length - 1) {
              handleClose()
            }
          }}
          direction={drawerDirection}
          dismissible={dismissible}
          repositionInputs={false}
        >
          <DrawerContent
            covered={covered}
            hideHandle={hideHandle}
            className="h-full w-full max-w-full bg-white"
          >
            <DrawerTitle className="sr-only">{title || 'Menu'}</DrawerTitle>
            <Content {...(config.props || {})} closeDrawer={handleClose} />
            {nextDrawer}
          </DrawerContent>
        </DrawerPrimitive>
      )
    }

    // For partial-width left drawers (e.g. ongoing-sales)
    if (drawerDirection === 'left' && !fullScreen) {
      return (
        <DrawerPrimitive
          key={`${config.type}-${index}`}
          open={isOpen}
          onOpenChange={(open) => {
            if (!open && index === configs.length - 1) {
              handleClose()
            }
          }}
          direction="left"
          dismissible={dismissible}
          repositionInputs={false}
        >
          <DrawerContent
            covered={covered}
            hideHandle={true}
            className={`h-full w-[75vw] max-w-[75%] bg-[#f4f6f8] overflow-hidden ${contentClassName || ''}`}
          >
            <DrawerTitle className="sr-only">
              {title || 'Ongoing sales'}
            </DrawerTitle>
            <Content {...(config.props || {})} closeDrawer={handleClose} />
            {nextDrawer}
          </DrawerContent>
        </DrawerPrimitive>
      )
    }

    // For full screen bottom drawers, use near-full-screen height
    if (fullScreen && drawerDirection === 'bottom') {
      return (
        <DrawerPrimitive
          key={`${config.type}-${index}`}
          open={isOpen}
          onOpenChange={(open) => {
            if (!open && index === configs.length - 1) {
              handleClose()
            }
          }}
          direction={drawerDirection}
          dismissible={dismissible}
          fixed
          repositionInputs={false}
        >
          <DrawerContent
            covered={covered}
            hideHandle={hideHandle}
            className={`${config.type === 'bank-transfer' || config.type === 'profile-share' || config.type === 'share-transfer' || config.type === 'obtain-kit' || config.type === 'collect-payment' || config.type === 'business-intro' || config.type === 'record-sale' || config.type === 'new-expense' || config.type === 'record-repayment' ? 'bg-white' : 'bg-[#f4f6f8]'} max-w-125 mx-auto rounded-t-[32px] ${contentClassName || ''}`}
          >
            {noHeader ? (
              <>
                <DrawerTitle className="sr-only">
                  {title || 'Share'}
                </DrawerTitle>
                <Content {...(config.props || {})} closeDrawer={handleClose} />
                {nextDrawer}
              </>
            ) : (
              <>
                {/* Header */}
                <DrawerHeader className="flex flex-row items-center justify-between py-1.5 px-4">
                  <div className="w-9 h-9 flex items-center justify-center">
                    {HeaderLeft && <HeaderLeft {...(config.props || {})} />}
                  </div>

                  <DrawerTitle className="font-bold text-base text-black">
                    {config.type === 'bank-transfer' ? (
                      <>
                        <p className="text-[#00000080] text-xs font-medium text-center leading-none flex items-center justify-center gap-0.5">
                          <Check size={16} color="#67CE67" />{' '}
                          <span>Account number copied</span>
                        </p>
                        <span className="text-base font-bold text-black leading-none mt-1 block text-center">
                          Open your bank app and paste
                        </span>
                      </>
                    ) : (
                      <span className="text-base font-bold text-black leading-none mt-1 block text-center">
                        {title}
                      </span>
                    )}
                  </DrawerTitle>

                  <button
                    type="button"
                    onClick={handleClose}
                    aria-label="Close drawer"
                    className="w-9 h-9 flex items-center justify-center"
                  >
                    <X className="w-6 h-6 text-black" />
                  </button>
                </DrawerHeader>

                {/* Content */}
                <Content {...(config.props || {})} closeDrawer={handleClose} />
                {nextDrawer}
              </>
            )}
          </DrawerContent>
        </DrawerPrimitive>
      )
    }

    return (
      <DrawerPrimitive
        key={`${config.type}-${index}`}
        open={isOpen}
        onOpenChange={(open) => {
          if (!open && index === configs.length - 1) {
            handleClose()
          }
        }}
        direction={drawerDirection}
        dismissible={dismissible}
        fixed={drawerDirection === 'bottom'}
        repositionInputs={false}
      >
        <DrawerContent
          covered={covered}
          hideHandle={hideHandle}
          className={`${
            [
              'bank-transfer',
              'checkout',
              'checkout-sale',
              'expense-checkout',
              'collect-payment',
              'sale-items',
              'variant-selector',
              'repayment-summary',
              'send-reminder',
              'recommend-business-sms',
              'add-customer',
              'add-supplier',
              'customer-sort',
              'plan-checkout',
              'cancel-plan',
              'business-intro',
              'category-form',
              'category-options',
              'delete-category',
              'archive-product',
              'pay-catalogue',
              'pay-current-purchase',
              'unconfirmed-details',
            ].includes(config.type)
              ? 'bg-white'
              : 'bg-[#f5f6f8]'
          } max-w-125 mx-auto rounded-t-3xl data-[vaul-drawer-direction=bottom]:max-h-[80dvh] data-[vaul-drawer-direction=bottom]:overscroll-contain ${contentClassName || ''}`}
        >
          {noHeader ? (
            <>
              <DrawerTitle className="sr-only">{title || 'Menu'}</DrawerTitle>
              <Content {...(config.props || {})} closeDrawer={handleClose} />
              {nextDrawer}
            </>
          ) : (
            <>
              {/* Header */}
              <DrawerHeader className="flex flex-row items-center justify-between py-1.5 px-4">
                <div className="w-9 h-9 flex items-center justify-center">
                  {HeaderLeft && <HeaderLeft {...(config.props || {})} />}
                </div>

                <DrawerTitle className="font-bold text-base text-black">
                  {config.type === 'bank-transfer' ? (
                    <>
                      <p className="text-[#00000080] text-xs font-medium text-center leading-none flex items-center justify-center gap-0.5">
                        <Check size={16} color="#67CE67" />{' '}
                        <span>Account number copied</span>
                      </p>
                      <span className="text-base font-bold text-black leading-none mt-1 block text-center">
                        Open your bank app and paste
                      </span>
                    </>
                  ) : (
                    title
                  )}
                </DrawerTitle>

                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close drawer"
                  className="w-9 h-9 flex items-center justify-center"
                >
                  <X className="w-6 h-6 text-black" />
                </button>
              </DrawerHeader>

              {/* Content */}
              <Content {...(config.props || {})} closeDrawer={handleClose} />
              {nextDrawer}
            </>
          )}
        </DrawerContent>
      </DrawerPrimitive>
    )
  }

  return <>{renderDrawer(0)}</>
}
