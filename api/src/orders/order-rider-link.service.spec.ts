import {
  BadRequestException,
  GoneException,
  NotFoundException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { OrderRiderLinkService } from "./order-rider-link.service";

const MERCHANT = String(new Types.ObjectId());
const TOKEN = "t".repeat(43);

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const leanExec = <T>(value: T) => ({
  select: () => ({ lean: () => exec(value) }),
  lean: () => exec(value),
});

function riderOrder(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    merchantId: new Types.ObjectId(MERCHANT),
    sequence: 7,
    status: "on_the_way",
    customerName: "Omotola Adewale",
    customerPhone: "+2348033334444",
    items: [{ name: "Shampoo", quantity: 2, unitPrice: 4000 }],
    fulfilment: {
      mode: "delivery",
      deliveredBy: "rider",
      address: "32 Ajose Adeogun Street",
      rider: { name: "Tunde Bello", phone: "+2348023456789" },
    },
    ...overrides,
  };
}

function setup(
  order: Record<string, unknown> | null,
  opts: { token?: string } = {},
) {
  const orderModel = {
    findOne: jest.fn(() => ({ select: () => exec(order) })),
    findById: jest.fn(() =>
      leanExec(opts.token ? { riderLinkToken: opts.token } : {}),
    ),
    findOneAndUpdate: jest.fn(
      (_f: unknown, update: { $set: { riderLinkToken: string } }) =>
        leanExec({ riderLinkToken: update.$set.riderLinkToken }),
    ),
  };
  const userModel = {
    findById: jest.fn(() =>
      leanExec({
        businessName: "Aliyah Bada Stores",
        fullPhoneNumber: "+2348011112222",
      }),
    ),
  };
  const orders = {
    load: jest.fn(() => Promise.resolve(order)),
    sendOut: jest.fn(() => Promise.resolve({ id: "view" })),
  };
  const closed = {
    ...(order ?? {}),
    status: "completed",
    completedAt: new Date(),
    handover: { method: "pin", by: { kind: "rider" }, at: new Date() },
  };
  const handover = {
    closeWithProof: jest.fn(() => Promise.resolve(closed)),
  };
  const service = new OrderRiderLinkService(
    orderModel as never,
    userModel as never,
    orders as never,
    handover as never,
  );
  return { service, orderModel, orders, handover };
}

describe("OrderRiderLinkService.forSeller", () => {
  it("makes the link once and gives it to the shop", async () => {
    const t = setup(riderOrder());
    const link = await t.service.forSeller(MERCHANT, "id");
    expect(link.url).toMatch(/\/rider\/[A-Za-z0-9_-]{43}$/);
    expect(link.phone).toBe("+2348023456789");
    expect(t.orderModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it("reuses the link it already made", async () => {
    const t = setup(riderOrder(), { token: TOKEN });
    const link = await t.service.forSeller(MERCHANT, "id");
    expect(link.url).toMatch(new RegExp(`/rider/${TOKEN}$`));
    expect(t.orderModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("only has a link while a rider is out with the order", async () => {
    const t = setup(riderOrder({ status: "ready" }));
    await expect(t.service.forSeller(MERCHANT, "id")).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe("OrderRiderLinkService.sendOut", () => {
  it("makes the rider link when a rider order goes out", async () => {
    const t = setup(riderOrder());
    await t.service.sendOut(MERCHANT, "id");
    expect(t.orders.sendOut).toHaveBeenCalled();
    expect(t.orderModel.findOneAndUpdate).toHaveBeenCalled();
  });

  it("makes no link when the shop delivers it", async () => {
    const t = setup(
      riderOrder({ fulfilment: { mode: "delivery", deliveredBy: "self" } }),
    );
    await t.service.sendOut(MERCHANT, "id");
    expect(t.orderModel.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe("OrderRiderLinkService.view", () => {
  it("shows the delivery to the rider", async () => {
    const t = setup(riderOrder());
    const view = await t.service.view(TOKEN);
    expect(view).toEqual(
      expect.objectContaining({
        state: "delivery",
        number: "#007",
        itemCount: 2,
      }),
    );
  });

  it("doesn't look up a malformed or unknown link", async () => {
    const t = setup(null);
    await expect(t.service.view("nope")).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(t.orderModel.findOne).not.toHaveBeenCalled();
    await expect(t.service.view(TOKEN)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe("OrderRiderLinkService.handOver", () => {
  it("closes the order as the rider and confirms it", async () => {
    const t = setup(riderOrder());
    const view = await t.service.handOver(TOKEN, { pin: "1234" });
    expect(t.handover.closeWithProof).toHaveBeenCalledWith(
      expect.anything(),
      { pin: "1234" },
      { kind: "rider", name: "Tunde Bello" },
    );
    expect(view.state).toBe("handed_over");
  });

  it("refuses once the link has ended", async () => {
    const t = setup(riderOrder({ status: "cancelled" }));
    await expect(
      t.service.handOver(TOKEN, { pin: "1234" }),
    ).rejects.toBeInstanceOf(GoneException);
    expect(t.handover.closeWithProof).not.toHaveBeenCalled();
  });
});
