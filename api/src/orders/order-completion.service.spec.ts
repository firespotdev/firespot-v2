import { Types } from "mongoose";
import { OrderCompletionService } from "./order-completion.service";

const saleId = new Types.ObjectId();

function setup(saleFails = false) {
  const orderModel = {
    updateOne: jest.fn(() => Promise.resolve({})),
    find: jest.fn(() => ({
      limit: () => ({ exec: () => Promise.resolve([]) }),
    })),
  };
  const userModel = {
    findById: () => ({
      select: () => ({
        lean: () => ({
          exec: () => Promise.resolve({ businessName: "Aliyah Stores" }),
        }),
      }),
    }),
  };
  const sales = {
    recordOrderSale: jest.fn(() =>
      saleFails
        ? Promise.reject(new Error("db down"))
        : Promise.resolve({ _id: saleId }),
    ),
  };
  const notifier = { orderChanged: jest.fn(() => Promise.resolve()) };
  const service = new OrderCompletionService(
    orderModel as never,
    userModel as never,
    sales as never,
    notifier as never,
  );
  jest
    .spyOn(
      (service as unknown as { logger: { error: () => void } }).logger,
      "error",
    )
    .mockImplementation(() => {});
  return { service, orderModel, sales, notifier };
}

const order = (method: string) =>
  ({
    _id: new Types.ObjectId(),
    merchantId: new Types.ObjectId(),
    sequence: 1,
    total: 14400,
    paystackFee: 316,
    completedAt: new Date(),
    items: [{ name: "Spritz", quantity: 2, unitPrice: 6000 }],
    fulfilment: { mode: "delivery" },
    handover: { method },
  }) as never;

describe("OrderCompletionService.finish", () => {
  it("writes the sale, links it to the order and thanks the customer", async () => {
    const { service, orderModel, notifier } = setup();
    await service.finish(order("qr"));
    expect(orderModel.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: { saleId },
    });
    expect(notifier.orderChanged).toHaveBeenCalledWith(expect.anything(), {
      customer: [
        "Order #001 delivered",
        expect.stringContaining("Aliyah Stores"),
      ],
      seller: undefined,
    });
  });

  it("tells the shop too when the order closed on its own", async () => {
    const { service, notifier } = setup();
    await service.finish(order("auto"));
    expect(notifier.orderChanged).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        seller: [
          "Order #001 completed",
          expect.stringContaining("NGN 14,012.00"),
        ],
      }),
    );
  });

  it("still tells both sides if the sale couldn't be written", async () => {
    const { service, orderModel, notifier } = setup(true);
    await service.finish(order("pin"));
    expect(orderModel.updateOne).not.toHaveBeenCalled();
    expect(notifier.orderChanged).toHaveBeenCalled();
  });
});
