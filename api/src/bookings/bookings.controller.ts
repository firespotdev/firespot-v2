import { FileInterceptor } from "@nestjs/platform-express";
import { BookingQuotesService } from "./booking-quotes.service";
import { AskQuoteDto, SendQuoteDto } from "./dto/booking-quote.dto";
import {
  Body,
  Controller,
  FileTypeValidator,
  Get,
  HttpCode,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  Post,
  Query,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { BookingShopService } from "./booking-shop.service";
import { BookingsService } from "./bookings.service";
import { ShopBookingsService } from "./shop-bookings.service";
import {
  BookingServicesQuery,
  BookingSlotsQuery,
  ChangeBookingTimeDto,
  CreateBookingDto,
  PayBookingDto,
} from "./dto/booking.dto";
import {
  AnswerBookingTimeDto,
  CheckInBookingDto,
  CollectBalanceDto,
  CancelBookingDto,
  RefundDepositDto,
  AnswerTimeChangeDto,
  ReassignBookingDto,
  DeclineBookingDto,
  ShopBookingListQuery,
  ShopBookingSlotsQuery,
  SuggestBookingTimeDto,
  BlockTimeDto,
  CalendarMonthQuery,
  CreateShopBookingDto,
} from "./dto/shop-booking.dto";
import { BookingCalendarService } from "./booking-calendar.service";
import { BookingCreateService } from "./booking-create.service";

type AuthedRequest = { user: { userId: string } };

/** What a shop offers and when. No sign-in needed. */
@ApiTags("bookings")
@Controller("public/bookings/:merchantId")
export class PublicBookingsController {
  constructor(private readonly shops: BookingShopService) {}

  @Get("services")
  @ApiOperation({ summary: "The services a shop takes bookings for" })
  services(@Param("merchantId") merchantId: string) {
    return this.shops.catalogue(merchantId);
  }

  @Get("services/:serviceId")
  @ApiOperation({ summary: "One bookable service" })
  service(
    @Param("merchantId") merchantId: string,
    @Param("serviceId") serviceId: string,
  ) {
    return this.shops.service(merchantId, serviceId);
  }

  @Get("people")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: "Who can attend, and when each is next free" })
  async people(
    @Param("merchantId") merchantId: string,
    @Query() query: BookingServicesQuery,
  ) {
    const shop = await this.shops.load(merchantId);
    const services = await this.shops.pick(merchantId, query.serviceIds);
    return this.shops.people(shop, services);
  }

  @Get("slots")
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: "Open start times on a date" })
  async slots(
    @Param("merchantId") merchantId: string,
    @Query() query: BookingSlotsQuery,
  ) {
    const shop = await this.shops.load(merchantId);
    const services = await this.shops.pick(merchantId, query.serviceIds, {
      quote: query.quote === "true",
    });
    const person = this.shops.person(shop, query.staff);
    const slots = await this.shops.slots(shop, services, query.date, person);
    return { date: query.date, timeZone: shop.timeZone, slots };
  }
}

@ApiTags("bookings")
@ApiBearerAuth()
@Controller("bookings")
@UseGuards(JwtAuthGuard)
export class BookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly quotes: BookingQuotesService,
  ) {}

  @Post("quotes/photos")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor("photo"))
  @ApiConsumes("multipart/form-data")
  @ApiOperation({ summary: "Quotes / Ask: upload a reference photo" })
  uploadQuotePhoto(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: /(jpg|jpeg|png|webp|heic)$/ }),
        ],
      }),
    )
    photo: Express.Multer.File,
  ) {
    return this.quotes.uploadPhoto(photo.buffer);
  }

  @Post("quotes")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Quotes / Ask: ask a shop for a price" })
  ask(@Request() req: AuthedRequest, @Body() dto: AskQuoteDto) {
    return this.quotes.ask(req.user.userId, dto);
  }

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Hold a time and price the deposit" })
  create(@Request() req: AuthedRequest, @Body() dto: CreateBookingDto) {
    return this.bookings.create(req.user.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: "Your bookings" })
  list(@Request() req: AuthedRequest) {
    return this.bookings.list(req.user.userId);
  }

  @Get(":id")
  @ApiOperation({ summary: "One of your bookings" })
  get(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.bookings.get(req.user.userId, id);
  }

  @Post(":id/pay")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Pay the deposit with Paystack" })
  pay(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: PayBookingDto,
  ) {
    return this.bookings.pay(req.user.userId, id, dto);
  }

  @Post(":id/balance/pay")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: "Pay the balance the shop asked for, with Paystack",
  })
  payBalance(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: PayBookingDto,
  ) {
    return this.bookings.payBalance(req.user.userId, id, dto);
  }

  @Post(":id/answer")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Take or turn down the time the shop suggested" })
  answer(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: AnswerBookingTimeDto,
  ) {
    return this.bookings.answer(req.user.userId, id, dto);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @ApiOperation({ summary: "Cancel a confirmed booking" })
  cancel(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.bookings.cancel(req.user.userId, id);
  }

  @Post(":id/time")
  @HttpCode(200)
  @ApiOperation({ summary: "Move a confirmed booking to another free time" })
  changeTime(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: ChangeBookingTimeDto,
  ) {
    return this.bookings.changeTime(req.user.userId, id, dto);
  }

  @Get(":id/slots")
  @ApiOperation({ summary: "Free times for a booking the shop moved" })
  slots(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Query() query: ShopBookingSlotsQuery,
  ) {
    return this.bookings.slots(req.user.userId, id, query.date);
  }
}

/** The shop's bookings and its answers to requests. */
@ApiTags("bookings")
@ApiBearerAuth()
@Controller("shop/bookings")
@UseGuards(JwtAuthGuard)
export class ShopBookingsController {
  constructor(
    private readonly bookings: ShopBookingsService,
    private readonly calendar: BookingCalendarService,
    private readonly creator: BookingCreateService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: "Book a customer in and text them the deposit link",
  })
  create(@Request() req: AuthedRequest, @Body() body: CreateShopBookingDto) {
    return this.creator.create(req.user.userId, body);
  }

  @Get("calendar/day")
  @ApiOperation({ summary: "Calendar: the shop's bookings on one day" })
  calendarDay(
    @Request() req: AuthedRequest,
    @Query() query: ShopBookingSlotsQuery,
  ) {
    return this.calendar.day(req.user.userId, query.date);
  }

  @Get("calendar/month")
  @ApiOperation({ summary: "Pick a date: how busy each day of a month is" })
  calendarMonth(
    @Request() req: AuthedRequest,
    @Query() query: CalendarMonthQuery,
  ) {
    return this.calendar.month(req.user.userId, query.month);
  }

  @Post("calendar/blocks")
  @ApiOperation({ summary: "Block time so nobody can book it" })
  blockTime(@Request() req: AuthedRequest, @Body() body: BlockTimeDto) {
    return this.calendar.block(req.user.userId, body);
  }

  @Get()
  @ApiOperation({ summary: "The shop's bookings, one tab at a time" })
  list(@Request() req: AuthedRequest, @Query() query: ShopBookingListQuery) {
    return this.bookings.list(req.user.userId, query.tab ?? "requests");
  }

  @Get("customer/:recordId")
  @ApiOperation({ summary: "Every booking one of the shop's customers made" })
  forCustomer(
    @Request() req: AuthedRequest,
    @Param("recordId") recordId: string,
  ) {
    return this.bookings.forCustomer(req.user.userId, recordId);
  }

  @Get(":id")
  @ApiOperation({ summary: "One of the shop's bookings" })
  get(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.bookings.get(req.user.userId, id);
  }

  @Get(":id/slots")
  @ApiOperation({ summary: "Free times to suggest instead" })
  slots(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Query() query: ShopBookingSlotsQuery,
  ) {
    return this.bookings.slots(req.user.userId, id, query.date);
  }

  @Post(":id/quote")
  @HttpCode(200)
  @ApiOperation({ summary: "Quotes / Send quote: price a quote request" })
  sendQuote(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: SendQuoteDto,
  ) {
    return this.bookings.quote(req.user.userId, id, dto);
  }

  @Post(":id/accept")
  @HttpCode(200)
  @ApiOperation({ summary: "Accept a booking request" })
  accept(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.bookings.accept(req.user.userId, id);
  }

  @Post(":id/decline")
  @HttpCode(200)
  @ApiOperation({ summary: "Decline a booking request and refund the deposit" })
  decline(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: DeclineBookingDto,
  ) {
    return this.bookings.decline(req.user.userId, id, dto);
  }

  @Post(":id/suggest")
  @HttpCode(200)
  @ApiOperation({ summary: "Suggest another time for a booking request" })
  suggest(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: SuggestBookingTimeDto,
  ) {
    return this.bookings.suggest(req.user.userId, id, dto);
  }

  @Post(":id/check-in")
  @HttpCode(200)
  @ApiOperation({ summary: "Check the customer in with their QR or PIN" })
  checkIn(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: CheckInBookingDto,
  ) {
    return this.bookings.checkIn(req.user.userId, id, dto);
  }

  @Post(":id/extend")
  @HttpCode(200)
  @ApiOperation({ summary: "Add 30 minutes to a visit that is running over" })
  extend(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.bookings.extend(req.user.userId, id);
  }

  @Post(":id/collect")
  @HttpCode(200)
  @ApiOperation({
    summary: "Ask the customer to pay the balance, or part of it",
  })
  collect(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: CollectBalanceDto,
  ) {
    return this.bookings.collect(req.user.userId, id, dto);
  }

  @Post(":id/collect/cash")
  @HttpCode(200)
  @ApiOperation({ summary: "Record the amount asked as paid in cash" })
  recordCash(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.bookings.recordCash(req.user.userId, id);
  }

  @Post(":id/no-show")
  @HttpCode(200)
  @ApiOperation({ summary: "Mark that the customer didn't come" })
  noShow(@Request() req: AuthedRequest, @Param("id") id: string) {
    return this.bookings.noShow(req.user.userId, id);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @ApiOperation({
    summary: "Cancel a confirmed booking and refund the deposit",
  })
  cancel(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: CancelBookingDto,
  ) {
    return this.bookings.cancel(req.user.userId, id, dto);
  }

  @Post(":id/refund")
  @HttpCode(200)
  @ApiOperation({ summary: "Refund all or part of a deposit the shop kept" })
  refund(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: RefundDepositDto,
  ) {
    return this.bookings.refundDeposit(req.user.userId, id, dto);
  }

  @Post(":id/time-change")
  @HttpCode(200)
  @ApiOperation({ summary: "Answer the new time the customer asked for" })
  answerTimeChange(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: AnswerTimeChangeDto,
  ) {
    return this.bookings.answerTimeChange(req.user.userId, id, dto);
  }

  @Post(":id/attendee")
  @HttpCode(200)
  @ApiOperation({ summary: "Change who attends the booking" })
  reassign(
    @Request() req: AuthedRequest,
    @Param("id") id: string,
    @Body() dto: ReassignBookingDto,
  ) {
    return this.bookings.reassign(req.user.userId, id, dto);
  }
}
