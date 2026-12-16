import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { BookingQuotesService } from "./booking-quotes.service";

const merchantId = new Types.ObjectId();
const customerId = new Types.ObjectId();
const serviceId = new Types.ObjectId();
const bookingId = new Types.ObjectId();
const now = new Date("2026-11-16T10:29:00Z");
const startsAt = "2026-12-05T06:00:00.000Z";
const HOUR = 60 * 60_000;

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(
  opts: {
    customer?: Record<string, unknown> | null;
    booking?: Record<string, unknown> | null;
    deposit?: { depositType: "FIXED" | "PERCENTAGE"; amount: number } | null;
    canPayOnline?: boolean;
    moved?: boolean;
  } = {},
) {
  const customer =
    opts.customer === null
      ? null
      : {
          _id: customerId,
          fullName: "Chiamaka Obi",
          fullPhoneNumber: "+2348000000101",
          ...opts.customer,
        };
  const booking =
    opts.booking === null
      ? null
      : {
          _id: bookingId,
          merchantId,
          customerUserId: customerId,
          customerName: "Chiamaka Obi",
          customerPhone: "+2348000000101",
          status: "asked",
          sequence: 7,
          startsAt: new Date(startsAt),
          services: [{ name: "Bridal hair and makeup" }],
          ...opts.booking,
        };
  const created: any[] = [];
  const updates: any[] = [];
  const bookingModel = {
    create: jest.fn((fields: any) => {
      const doc = { _id: bookingId, createdAt: now, ...fields };
      created.push(doc);
      return Promise.resolve(doc);
    }),
    findOne: jest.fn(() => exec(booking)),
    findOneAndUpdate: jest.fn((filter: any, update: any) => {
      updates.push({ filter, update });
      return exec(opts.moved === false ? null : { ...booking, ...update.$set });
    }),
  };
  const userModel = {
    findById: jest.fn(() => ({ select: () => exec(customer) })),
  };
  const shop = {
    merchant: { _id: merchantId, businessName: "Aliyah Bada Stores" },
    setup: {
      deposit:
        opts.deposit === null
          ? undefined
          : (opts.deposit ?? { depositType: "PERCENTAGE", amount: 25 }),
    },
    timeZone: "Africa/Lagos",
    capacity: 1,
    staff: [],
    canPayOnline: opts.canPayOnline ?? true,
  };
  const service = {
    _id: serviceId,
    name: "Bridal hair and makeup",
    price: 0,
    durationMinutes: 300,
    gapMinutes: 0,
  };
  const shops = {
    load: jest.fn(() => Promise.resolve(shop)),
    pick: jest.fn(() => Promise.resolve([service])),
    assertOpen: jest.fn(() => Promise.resolve()),
  };
  const payments = { nextSequence: jest.fn(() => Promise.resolve(7)) };
  const notifier = {
    bookingChanged: jest.fn(() => Promise.resolve()),
    remindCustomer: jest.fn(() => Promise.resolve()),
  };
  const cloudinary = {
    uploadEvidence: jest.fn(() =>
      Promise.resolve({
        url: "https://res.cloudinary.com/demo/image/upload/flare/booking-quotes/a.jpg",
        publicId: "a",
      }),
    ),
  };
  const quotes = new BookingQuotesService(
    bookingModel as any,
    userModel as any,
    shops as any,
    payments as any,
    notifier as any,
    cloudinary as any,
  );
  return {
    quotes,
    bookingModel,
    shops,
    payments,
    notifier,
    cloudinary,
    created,
    updates,
  };
}

const ask = {
  merchantId: String(merchantId),
  serviceId: String(serviceId),
  startsAt,
  note: "  Bridal hair and makeup for me and 2 bridesmaids.  ",
  photos: [
    "https://res.cloudinary.com/demo/image/upload/flare/booking-quotes/a.jpg",
  ],
};

describe("BookingQuotesService.ask", () => {
  it("files the request with a number and a day for the shop to price it", async () => {
    const { quotes, created, shops } = setup();
    const result = await quotes.ask(String(customerId), ask, now);
    expect(shops.pick).toHaveBeenCalledWith(
      String(merchantId),
      [String(serviceId)],
      { quote: true },
    );
    expect(created[0]).toMatchObject({
      merchantId,
      customerUserId: customerId,
      customerName: "Chiamaka Obi",
      status: "asked",
      sequence: 7,
      deposit: 0,
      askNote: "Bridal hair and makeup for me and 2 bridesmaids.",
      askPhotos: ask.photos,
      requestedAt: now,
      respondBy: new Date(now.getTime() + 24 * HOUR),
      startsAt: new Date(startsAt),
    });
    expect(result).toEqual({ id: String(bookingId), number: "BK07" });
  });

  it("gives the shop only until the start when that's sooner", async () => {
    const { quotes, created } = setup();
    const soon = new Date(now.getTime() + 5 * HOUR).toISOString();
    await quotes.ask(String(customerId), { ...ask, startsAt: soon }, now);
    expect(created[0].respondBy).toEqual(new Date(soon));
  });

  it("tells the shop a request came in", async () => {
    const { quotes, notifier } = setup();
    await quotes.ask(String(customerId), ask, now);
    const [, messages] = notifier.bookingChanged.mock.calls[0] as any;
    expect(messages.shop[0]).toBe("New quote request");
    expect(messages.shop[1]).toContain(
      "Chiamaka Obi wants a price for Bridal hair and makeup",
    );
  });

  it("only takes a time the shop is open", async () => {
    const { quotes, shops, bookingModel } = setup();
    shops.assertOpen.mockImplementationOnce(() =>
      Promise.reject(new ConflictException("That time was just taken")),
    );
    await expect(quotes.ask(String(customerId), ask, now)).rejects.toThrow(
      "That time was just taken",
    );
    expect(bookingModel.create).not.toHaveBeenCalled();
  });

  it("won't let a shop ask itself", async () => {
    const { quotes } = setup();
    await expect(
      quotes.ask(String(merchantId), ask, now),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("needs the customer's phone number", async () => {
    const { quotes } = setup({ customer: { fullPhoneNumber: undefined } });
    await expect(
      quotes.ask(String(customerId), ask, now),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("needs a note", async () => {
    const { quotes } = setup();
    await expect(
      quotes.ask(String(customerId), { ...ask, note: "   " }, now),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

const lines = [
  { name: "Bridal hair and makeup • bride + 2", quantity: 1, price: 85_000 },
  { name: "Home service • Lekki Phase 1", quantity: 1, price: 10_000 },
];

describe("BookingQuotesService.send", () => {
  it("sends the price with the shop's deposit, valid for a day", async () => {
    const { quotes, updates } = setup();
    await quotes.send(String(merchantId), String(bookingId), { lines }, now);
    const { filter, update } = updates[0];
    expect(filter).toEqual({ _id: bookingId, status: "asked" });
    expect(update.$set).toMatchObject({
      status: "quoted",
      total: 95_000,
      deposit: 23_750,
      answerBy: new Date(now.getTime() + 24 * HOUR),
      quote: {
        lines,
        total: 95_000,
        sentAt: now,
        validUntil: new Date(now.getTime() + 24 * HOUR),
      },
    });
    expect(update.$unset).toEqual({ respondBy: 1 });
  });

  it("texts the customer the price and the link to pay", async () => {
    const { quotes, notifier } = setup();
    await quotes.send(String(merchantId), String(bookingId), { lines }, now);
    const [, [title, body], options] = notifier.remindCustomer.mock
      .calls[0] as any;
    expect(title).toBe("Quote from Aliyah Bada Stores");
    expect(body).toContain("₦95,000");
    expect(body).toContain("₦23,750 deposit");
    expect(options.link).toMatch(/\/book\/[0-9a-f]{24}$/);
  });

  it("only answers the shop's own open request", async () => {
    const { quotes, bookingModel } = setup();
    await quotes.send(String(merchantId), String(bookingId), { lines }, now);
    expect(bookingModel.findOne).toHaveBeenCalledWith({
      _id: bookingId,
      merchantId,
    });
  });

  it("refuses a request it can't find", async () => {
    const { quotes } = setup({ booking: null });
    await expect(
      quotes.send(String(merchantId), String(bookingId), { lines }, now),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("refuses a request already answered", async () => {
    const { quotes } = setup({ booking: { status: "quoted" } });
    await expect(
      quotes.send(String(merchantId), String(bookingId), { lines }, now),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("needs a price", async () => {
    const { quotes } = setup();
    await expect(
      quotes.send(
        String(merchantId),
        String(bookingId),
        { lines: [{ name: "Hair", quantity: 1, price: 0 }] },
        now,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("needs a deposit rule and online payments", async () => {
    await expect(
      setup({ deposit: null }).quotes.send(
        String(merchantId),
        String(bookingId),
        { lines },
        now,
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      setup({ canPayOnline: false }).quotes.send(
        String(merchantId),
        String(bookingId),
        { lines },
        now,
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it("can't quote a time that has passed", async () => {
    const { quotes } = setup({
      booking: { startsAt: new Date(now.getTime() - HOUR) },
    });
    await expect(
      quotes.send(String(merchantId), String(bookingId), { lines }, now),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe("BookingQuotesService.uploadPhoto", () => {
  it("keeps the photo with the other quote photos", async () => {
    const { quotes, cloudinary } = setup();
    const result = await quotes.uploadPhoto(Buffer.from("x"));
    expect(cloudinary.uploadEvidence).toHaveBeenCalledWith(
      expect.any(Buffer),
      "flare/booking-quotes",
    );
    expect(result.url).toContain("/flare/booking-quotes/");
  });
});
