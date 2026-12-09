import "reflect-metadata";
import { BadRequestException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { Types } from "mongoose";
import { CreateProductDto, UpdateProductDto } from "./dto/product.dto";
import { ProductsService } from "./products.service";

describe("Product weight and stock", () => {
  const merchantId = String(new Types.ObjectId());
  const productId = String(new Types.ObjectId());
  const categoryId = new Types.ObjectId();
  const lekki = String(new Types.ObjectId());
  const ipaja = String(new Types.ObjectId());

  function setup(ownedSpots = [lekki, ipaja]) {
    const saved = (data: Record<string, unknown>): Record<string, unknown> => ({
      _id: new Types.ObjectId(productId),
      price: 4000,
      ...data,
      toObject(this: Record<string, unknown>) {
        return { ...this };
      },
    });
    const productModel = {
      create: jest.fn((data: Record<string, unknown>) =>
        Promise.resolve(saved(data)),
      ),
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ price: 4000 }),
        }),
      }),
      findOneAndUpdate: jest.fn(
        (_filter: unknown, update: { $set: Record<string, unknown> }) =>
          Promise.resolve(saved(update.$set)),
      ),
    };
    const categoryModel = {
      findOne: jest.fn().mockResolvedValue({ _id: categoryId }),
    };
    const spotModel = {
      find: jest.fn((filter: { _id: { $in: Types.ObjectId[] } }) => ({
        select: () => ({
          lean: () =>
            Promise.resolve(
              filter._id.$in
                .filter((id) => ownedSpots.includes(String(id)))
                .map((id) => ({ _id: id })),
            ),
        }),
      })),
    };
    const service = Object.create(ProductsService.prototype) as ProductsService;
    Object.assign(service, { productModel, categoryModel, spotModel });
    return { service, productModel, spotModel };
  }

  const base = {
    name: "La flame cologne",
    price: 4000,
    categoryId: String(categoryId),
  } as CreateProductDto;

  describe("DTO", () => {
    it("parses weight and stock sent as multipart strings", () => {
      const dto = plainToInstance(UpdateProductDto, {
        weightKg: "0.3",
        stock: JSON.stringify([{ spotId: lekki, quantity: 6 }]),
      });
      expect(validateSync(dto)).toEqual([]);
      expect(dto.weightKg).toBe(0.3);
      expect(dto.stock).toEqual([
        expect.objectContaining({ spotId: lekki, quantity: 6 }),
      ]);
    });

    it("treats an empty weight as clearing it", () => {
      const dto = plainToInstance(UpdateProductDto, { weightKg: "" });
      expect(validateSync(dto)).toEqual([]);
      expect(dto.weightKg).toBeNull();
    });

    it.each([
      [{ weightKg: -1 }],
      [{ weightKg: 1001 }],
      [{ stock: [{ spotId: lekki, quantity: -1 }] }],
      [{ stock: [{ spotId: lekki, quantity: 1.5 }] }],
      [{ stock: [{ spotId: "lekki", quantity: 2 }] }],
    ])("rejects %j", (body) => {
      const dto = plainToInstance(UpdateProductDto, body);
      expect(validateSync(dto)).not.toEqual([]);
    });
  });

  it("saves weight and stock per location on create", async () => {
    const { service, productModel } = setup();
    const product = await service.create(merchantId, {
      ...base,
      weightKg: 0.3,
      stock: [{ spotId: lekki, quantity: 6 }],
    });
    expect(productModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        weightKg: 0.3,
        stock: [{ spotId: new Types.ObjectId(lekki), quantity: 6 }],
      }),
    );
    expect(product).toMatchObject({
      weightKg: 0.3,
      stock: [{ spotId: lekki, quantity: 6 }],
    });
  });

  it("replaces the stock list on update", async () => {
    const { service, productModel } = setup();
    await service.update(productId, merchantId, {
      stock: [
        { spotId: lekki, quantity: 4 },
        { spotId: ipaja, quantity: 0 },
      ],
    });
    expect(productModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.anything(),
      {
        $set: expect.objectContaining({
          stock: [
            { spotId: new Types.ObjectId(lekki), quantity: 4 },
            { spotId: new Types.ObjectId(ipaja), quantity: 0 },
          ],
        }),
      },
      expect.anything(),
    );
  });

  it("rejects a location that isn't the shop's", async () => {
    const { service } = setup([lekki]);
    await expect(
      service.update(productId, merchantId, {
        stock: [{ spotId: ipaja, quantity: 2 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects the same location twice", async () => {
    const { service } = setup();
    await expect(
      service.update(productId, merchantId, {
        stock: [
          { spotId: lekki, quantity: 2 },
          { spotId: lekki, quantity: 3 },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("leaves stock alone when the update doesn't mention it", async () => {
    const { service, productModel, spotModel } = setup();
    await service.update(productId, merchantId, { name: "Cologne" });
    expect(spotModel.find).not.toHaveBeenCalled();
    const [, update] = productModel.findOneAndUpdate.mock.calls[0];
    expect(update.$set).not.toHaveProperty("stock");
  });
});
