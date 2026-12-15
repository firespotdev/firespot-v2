import { Types } from "mongoose";
import { SalesService } from "./sales.service";

const merchantId = new Types.ObjectId();
const customerUserId = new Types.ObjectId();
const orderId = new Types.ObjectId();

function setup(existing: unknown = null) {
  const created: Record<string, unknown>[] = [];
  const saleModel = {
    findOne: jest.fn(() => ({ exec: () => Promise.resolve(existing) })),
    create: jest.fn((doc: Record<string, unknown>) => {
      created.push(doc);
      return Promise.resolve({
        ...doc,
        _id: new Types.ObjectId(),
        toObject: () => doc,
      });
    }),
  };
  const server = { to: jest.fn(() => ({ emit: jest.fn() })) };
  const customersService = {
    findOrCreateForUser: jest.fn(() =>
      Promise.resolve({ _id: new Types.ObjectId() }),
    ),
  };
  const service = new SalesService(
    saleModel as any,
    {} as any,
    {} as any,
    {} as any,
    { server } as any,
    {} as any,
    {} as any,
    {} as any,
    customersService as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );
  return { service, saleModel, created, customersService };
}

const input = {
  id: orderId,
  merchantId,
  total: 14400,
  description: "Order #001",
  completedAt: new Date("2026-12-09T13:05:00Z"),
  customerUserId,
  customerName: "Omotola",
  channel: "bank_transfer",
  paystackFee: 316,
  paystackReference: "CHK-1",
  items: [{ productId: "p1", productName: "Spritz", price: 6000, quantity: 2 }],
};

describe("SalesService.recordOrderSale", () => {
  it("writes one Collected sale with the fee split and the customer", async () => {
    const { service, created, customersService } = setup();
    await service.recordOrderSale(input);
    expect(created[0]).toMatchObject({
      orderId,
      source: "Order",
      status: "CONFIRMED",
      amount: 14400,
      isCollection: true,
      paymentRail: "paystack",
      paymentMethod: "Bank Transfer",
      paystackFee: 316,
      firespotFee: 72,
      netAmount: 14012,
      recordedAt: input.completedAt,
    });
    expect(customersService.findOrCreateForUser).toHaveBeenCalledWith(
      merchantId,
      customerUserId,
    );
  });

  it("returns the existing sale when called again", async () => {
    const existing = { _id: new Types.ObjectId() };
    const { service, saleModel } = setup(existing);
    await expect(service.recordOrderSale(input)).resolves.toBe(existing);
    expect(saleModel.create).not.toHaveBeenCalled();
  });
});

describe("SalesService.recordBookingSale", () => {
  it("writes the deposit sale keyed on the booking", async () => {
    const bookingId = new Types.ObjectId();
    const { service, created, saleModel } = setup();
    await service.recordBookingSale({ ...input, id: bookingId });
    expect(saleModel.findOne).toHaveBeenCalledWith({ bookingId });
    expect(created[0]).toMatchObject({ bookingId, source: "Booking" });
    expect(created[0]).not.toHaveProperty("orderId");
  });
});

describe("SalesService.recordBookingBalanceSale", () => {
  const bookingId = new Types.ObjectId();

  it("writes a Paystack balance payment as its own sale, keyed on its reference", async () => {
    const { service, created, saleModel } = setup();
    await service.recordBookingBalanceSale({
      ...input,
      id: bookingId,
      total: 30000,
      paystackReference: "BKB-1",
      reference: "BKB-1",
      method: "paystack",
    });
    expect(saleModel.findOne).toHaveBeenCalledWith({
      reference: "BKB-1",
      bookingBalanceOf: bookingId,
    });
    expect(created[0]).toMatchObject({
      bookingBalanceOf: bookingId,
      reference: "BKB-1",
      source: "Booking",
      amount: 30000,
      isCollection: true,
      paymentRail: "paystack",
    });
    expect(created[0]).not.toHaveProperty("bookingId");
  });

  it("writes cash taken at the shop as a plain cash sale with no fees", async () => {
    const { service, created } = setup();
    await service.recordBookingBalanceSale({
      ...input,
      id: bookingId,
      total: 30000,
      paystackFee: undefined,
      paystackReference: undefined,
      channel: undefined,
      reference: "BKC-1",
      method: "cash",
    });
    expect(created[0]).toMatchObject({
      bookingBalanceOf: bookingId,
      reference: "BKC-1",
      source: "Booking",
      status: "CONFIRMED",
      paymentMethod: "Cash",
      amount: 30000,
      amountPaid: 30000,
      balanceOwed: 0,
    });
    expect(created[0].isCollection).toBeFalsy();
    expect(created[0].firespotFee).toBeUndefined();
  });

  it("returns the sale already written for that payment", async () => {
    const existing = { _id: new Types.ObjectId() };
    const { service, saleModel } = setup(existing);
    const sale = await service.recordBookingBalanceSale({
      ...input,
      id: bookingId,
      reference: "BKC-1",
      method: "cash",
    });
    expect(sale).toBe(existing);
    expect(saleModel.create).not.toHaveBeenCalled();
  });
});
