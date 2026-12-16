import {
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { BookingCreateService } from "./booking-create.service";

const merchantId = new Types.ObjectId();
const recordId = new Types.ObjectId();
const customerUserId = new Types.ObjectId();
const serviceId = new Types.ObjectId();
const now = new Date("2026-11-16T10:00:00Z");
const startsAt = "2026-11-19T09:00:00.000Z";

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(
  opts: {
    record?: Record<string, unknown> | null;
    deposit?: number;
    canPayOnline?: boolean;
    smsFails?: boolean;
  } = {},
) {
  const record =
    opts.record === null
      ? null
      : {
          _id: recordId,
          name: "Ifeoma Nwosu",
          phoneNumber: "+2348061182204",
          userId: customerUserId,
          ...opts.record,
        };
  const customerModel = {
    findOne: jest.fn(() => ({ lean: () => exec(record) })),
  };
  const created: any[] = [];
  const bookingModel = {
    create: jest.fn((fields: any) => {
      const doc = { _id: new Types.ObjectId(), createdAt: now, ...fields };
      created.push(doc);
      return Promise.resolve(doc);
    }),
    deleteOne: jest.fn(() => exec({})),
  };
  const shop = {
    merchant: { _id: merchantId, businessName: "Firespor" },
    setup: { deposit: { type: "FIXED", amount: opts.deposit ?? 10_000 } },
    timeZone: "Africa/Lagos",
    capacity: 1,
    staff: [],
    canPayOnline: opts.canPayOnline ?? true,
  };
  const services = [
    {
      _id: serviceId,
      name: "Knotless braids",
      price: 30_000,
      durationMinutes: 240,
      gapMinutes: 0,
      depositAmount: opts.deposit ?? 10_000,
    },
  ];
  const shops = {
    load: jest.fn(() => Promise.resolve(shop)),
    pick: jest.fn(() => Promise.resolve(services)),
    assertOpen: jest.fn(() => Promise.resolve()),
  };
  const payments = {
    send: jest.fn((booking: any) =>
      Promise.resolve({ ...booking, status: "confirmed", sequence: 7 }),
    ),
  };
  const sms = {
    sendSms: jest.fn(() =>
      opts.smsFails
        ? Promise.reject(new Error("Termii down"))
        : Promise.resolve({}),
    ),
  };
  const service = new BookingCreateService(
    bookingModel as any,
    customerModel as any,
    shops as any,
    payments as any,
    sms as any,
  );
  jest.spyOn((service as any).logger, "warn").mockImplementation(() => {});
  return {
    service,
    bookingModel,
    customerModel,
    shops,
    payments,
    sms,
    created,
  };
}

const input = {
  customerId: String(recordId),
  serviceIds: [String(serviceId)],
  startsAt,
};

describe("BookingCreateService.create", () => {
  beforeEach(() => {
    process.env.FRONTEND_URL = "https://lite.firespot.co/";
  });

  it("holds the time for four hours for the shop's customer", async () => {
    const { service, created } = setup();
    await service.create(String(merchantId), input, now);
    expect(created[0]).toMatchObject({
      merchantId,
      customerUserId,
      customerName: "Ifeoma Nwosu",
      customerPhone: "+2348061182204",
      bookedByShop: true,
      status: "held",
      total: 30_000,
      startsAt: new Date(startsAt),
    });
    expect(created[0].holdExpiresAt).toEqual(
      new Date(now.getTime() + 4 * 60 * 60_000),
    );
    expect(created[0].staffKey).toBeUndefined();
  });

  it("only looks for the customer among the shop's own", async () => {
    const { service, customerModel } = setup();
    await service.create(String(merchantId), input, now);
    expect(customerModel.findOne).toHaveBeenCalledWith({
      _id: recordId,
      merchantId,
    });
  });

  it("texts the customer the deposit link", async () => {
    const { service, sms, created } = setup();
    const result = await service.create(String(merchantId), input, now);
    const [to, message] = sms.sendSms.mock.calls[0] as unknown as [
      string,
      string,
    ];
    expect(to).toBe("+2348061182204");
    expect(message).toContain("Firespor booked you in for Knotless braids");
    expect(message).toContain("₦10,000 deposit");
    expect(message).toContain(
      `https://lite.firespot.co/book/${String(created[0]._id)}`,
    );
    expect(result).toMatchObject({ status: "held", texted: true });
  });

  it("confirms at once and still texts when there's no deposit", async () => {
    const { service, payments, sms, created } = setup({ deposit: 0 });
    const result = await service.create(String(merchantId), input, now);
    expect(payments.send).toHaveBeenCalledWith(created[0], now);
    expect(result).toMatchObject({ status: "confirmed", number: "BK07" });
    const [, message] = sms.sendSms.mock.calls[0] as unknown as [
      string,
      string,
    ];
    expect(message).toContain(
      `https://lite.firespot.co/activity/bookings/${String(created[0]._id)}`,
    );
    expect(message).not.toContain("deposit");
  });

  it("keeps the booking when the text fails, and says so", async () => {
    const { service, bookingModel } = setup({ smsFails: true });
    const result = await service.create(String(merchantId), input, now);
    expect(result.texted).toBe(false);
    expect(bookingModel.deleteOne).not.toHaveBeenCalled();
  });

  it("gives the time up when someone else held it first", async () => {
    const { service, shops, bookingModel, sms } = setup();
    shops.assertOpen
      .mockImplementationOnce(() => Promise.resolve())
      .mockImplementationOnce(() => Promise.reject(new Error("taken")));
    await expect(
      service.create(String(merchantId), input, now),
    ).rejects.toThrow("taken");
    expect(bookingModel.deleteOne).toHaveBeenCalled();
    expect(sms.sendSms).not.toHaveBeenCalled();
  });

  it("refuses a customer the shop doesn't have", async () => {
    const { service } = setup({ record: null });
    await expect(
      service.create(String(merchantId), input, now),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("refuses a bad customer id without looking it up", async () => {
    const { service, customerModel } = setup();
    await expect(
      service.create(String(merchantId), { ...input, customerId: "x" }, now),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(customerModel.findOne).not.toHaveBeenCalled();
  });

  it("refuses a customer record with no account behind it", async () => {
    const { service } = setup({ record: { userId: undefined } });
    await expect(
      service.create(String(merchantId), input, now),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it("won't book the shop in at its own shop", async () => {
    const { service } = setup({ record: { userId: merchantId } });
    await expect(
      service.create(String(merchantId), input, now),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("needs online payments to ask for a deposit", async () => {
    const { service, bookingModel } = setup({ canPayOnline: false });
    await expect(
      service.create(String(merchantId), input, now),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(bookingModel.create).not.toHaveBeenCalled();
  });
});
