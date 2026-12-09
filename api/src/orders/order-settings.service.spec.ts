import "reflect-metadata";
import { ForbiddenException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { Types } from "mongoose";
import { UpdateOrderSettingsDto } from "./dto/order-settings.dto";
import { DEFAULT_DELIVERY_AREAS } from "./order-settings";
import { OrderSettingsService } from "./order-settings.service";

const merchantId = String(new Types.ObjectId());

function setup(user: Record<string, unknown> | null) {
  const userModel = {
    findById: jest.fn(() => ({
      select: () => ({ lean: () => Promise.resolve(user) }),
    })),
    updateOne: jest.fn(() => Promise.resolve({ acknowledged: true })),
  };
  const service = new OrderSettingsService(userModel as never);
  return { service, userModel };
}

describe("OrderSettingsService", () => {
  it("gives a shop with no settings the defaults", async () => {
    const { service } = setup({ role: "merchant" });
    expect(await service.get(merchantId)).toEqual({
      storePickup: false,
      selfDelivery: false,
      courierDelivery: false,
      autoAccept: false,
      confirmWithinMinutes: 1440,
      deliveryAreas: DEFAULT_DELIVERY_AREAS,
    });
    expect(DEFAULT_DELIVERY_AREAS.map((a) => a.name)).toEqual([
      "Lagos Mainland",
      "Lagos Island",
      "Outside Lagos",
      "Outside Nigeria",
    ]);
    expect(DEFAULT_DELIVERY_AREAS.every((a) => a.fee === null)).toBe(true);
  });

  it("keeps saved values and fills in anything missing", async () => {
    const { service } = setup({
      role: "merchant",
      orderSettings: { storePickup: true, confirmWithinMinutes: 120 },
    });
    expect(await service.get(merchantId)).toMatchObject({
      storePickup: true,
      selfDelivery: false,
      confirmWithinMinutes: 120,
      deliveryAreas: DEFAULT_DELIVERY_AREAS,
    });
  });

  it("saves a change on top of what is there", async () => {
    const { service, userModel } = setup({
      role: "merchant",
      orderSettings: { storePickup: true },
    });
    const areas = [
      { id: "lagos-island", name: "Lagos Island", fee: 1500 },
      { id: "outside-nigeria", name: "Outside Nigeria", fee: null },
    ];
    const saved = await service.update(merchantId, {
      selfDelivery: true,
      deliveryAreas: areas,
    });
    const [filter, update] = userModel.updateOne.mock.calls[0] as unknown as [
      unknown,
      { $set: { orderSettings: Record<string, unknown> } },
    ];
    expect(filter).toEqual({ _id: new Types.ObjectId(merchantId) });
    expect(update.$set.orderSettings).toMatchObject({
      storePickup: true,
      selfDelivery: true,
      deliveryAreas: areas,
    });
    expect(saved.deliveryAreas).toEqual(areas);
  });

  it("keeps settings the request left out, even as undefined fields", async () => {
    const { service } = setup({
      role: "merchant",
      orderSettings: { storePickup: true, selfDelivery: true },
    });
    const dto = plainToInstance(UpdateOrderSettingsDto, {
      deliveryAreas: [{ id: "lagos-island", name: "Lagos Island", fee: 1500 }],
    });
    const saved = await service.update(merchantId, {
      ...dto,
      storePickup: undefined,
      selfDelivery: undefined,
    });
    expect(saved).toMatchObject({ storePickup: true, selfDelivery: true });
  });

  it("is only for shops", async () => {
    const { service } = setup({ role: "personal" });
    await expect(service.get(merchantId)).rejects.toThrow(ForbiddenException);
    await expect(service.update(merchantId, {})).rejects.toThrow(
      ForbiddenException,
    );
  });

  describe("DTO", () => {
    const valid = (body: object) =>
      validateSync(plainToInstance(UpdateOrderSettingsDto, body));

    it("accepts a full update", () => {
      expect(
        valid({
          storePickup: true,
          autoAccept: false,
          confirmWithinMinutes: 30,
          deliveryAreas: [{ id: "a1", name: "Lekki", fee: 2000 }],
        }),
      ).toEqual([]);
    });

    it.each([
      [{ confirmWithinMinutes: 10 }],
      [{ confirmWithinMinutes: 10081 }],
      [{ confirmWithinMinutes: 1.5 }],
      [{ deliveryAreas: [{ id: "a1", name: "", fee: 100 }] }],
      [{ deliveryAreas: [{ id: "a1", name: "Lekki", fee: -1 }] }],
      [{ deliveryAreas: [{ id: "a1", name: "Lekki", fee: 1_000_001 }] }],
      [
        {
          deliveryAreas: Array.from({ length: 21 }, (_, i) => ({
            id: `a${i}`,
            name: "x",
            fee: 1,
          })),
        },
      ],
    ])("rejects %j", (body) => {
      expect(valid(body)).not.toEqual([]);
    });

    it("rejects two areas with the same id", async () => {
      const { service } = setup({ role: "merchant" });
      await expect(
        service.update(merchantId, {
          deliveryAreas: [
            { id: "a1", name: "Lekki", fee: 1 },
            { id: "a1", name: "Ikoyi", fee: 2 },
          ],
        }),
      ).rejects.toThrow("Each delivery area must be different");
    });
  });
});
