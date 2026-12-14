import "reflect-metadata";
import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { Types } from "mongoose";
import { CreateProductDto, UpdateProductDto } from "./dto/product.dto";
import { ProductsService } from "./products.service";

describe("Bookable services", () => {
  const merchantId = String(new Types.ObjectId());
  const productId = String(new Types.ObjectId());
  const categoryId = new Types.ObjectId();

  const chain = (value: unknown) => {
    const query: Record<string, jest.Mock> = {};
    for (const key of ["select", "populate", "sort", "skip", "limit", "lean"]) {
      query[key] = jest.fn(() => query);
    }
    query.exec = jest.fn().mockResolvedValue(value);
    (query as unknown as { then: unknown }).then = (
      resolve: (v: unknown) => unknown,
    ) => Promise.resolve(value).then(resolve);
    return query;
  };

  function setup(storedKind?: "ITEM" | "SERVICE") {
    const productModel = {
      create: jest.fn(async (data: Record<string, unknown>) => ({
        _id: new Types.ObjectId(),
        ...data,
        toObject() {
          return { ...this };
        },
      })),
      find: jest.fn(() => chain([])),
      countDocuments: jest.fn(() => chain(0)),
      findOne: jest.fn(() =>
        chain(
          storedKind ? { kind: storedKind, price: 30_000 } : { price: 30_000 },
        ),
      ),
      findOneAndUpdate: jest.fn(
        async (
          _filter: unknown,
          update: { $set: Record<string, unknown> },
        ) => ({
          _id: new Types.ObjectId(productId),
          ...update.$set,
          toObject() {
            return { ...this };
          },
        }),
      ),
    };
    const categoryModel = {
      findOne: jest.fn().mockResolvedValue({ _id: categoryId }),
      find: jest.fn(() => chain([])),
    };
    const userModel = {
      find: jest.fn(() => ({ distinct: jest.fn(() => chain([])) })),
    };
    const qrKitModel = {
      distinct: jest.fn().mockResolvedValue([]),
      find: jest.fn(() => chain([])),
    };
    const service = Object.create(ProductsService.prototype) as ProductsService;
    Object.assign(service, {
      productModel,
      categoryModel,
      userModel,
      qrKitModel,
    });
    return { service, productModel, categoryModel };
  }

  const service = {
    name: "Knotless braids",
    price: 30_000,
    categoryId: String(categoryId),
    kind: "SERVICE",
    durationMinutes: 240,
  } as CreateProductDto;

  describe("DTO", () => {
    it("reads service fields sent as multipart strings", () => {
      const dto = plainToInstance(CreateProductDto, {
        ...service,
        price: "30000",
        durationMinutes: "240",
        gapMinutes: "30",
        depositAmount: "7500",
        bookingStatus: "PAUSED",
      });
      expect(validateSync(dto)).toEqual([]);
      expect(dto).toMatchObject({
        durationMinutes: 240,
        gapMinutes: 30,
        depositAmount: 7500,
      });
    });

    it("rejects an unknown kind or booking status", () => {
      expect(
        validateSync(
          plainToInstance(CreateProductDto, { ...service, kind: "ROOM" }),
        ),
      ).not.toEqual([]);
      expect(
        validateSync(
          plainToInstance(CreateProductDto, {
            ...service,
            bookingStatus: "OPEN",
          }),
        ),
      ).not.toEqual([]);
    });

    it("does not let an update change the kind", async () => {
      const pipe = new ValidationPipe({ transform: true, whitelist: true });
      const dto = await pipe.transform(
        { kind: "SERVICE" },
        { type: "body", metatype: UpdateProductDto },
      );
      expect(dto).not.toHaveProperty("kind");
    });
  });

  describe("create", () => {
    it("saves a service as bookable with no gap by default", async () => {
      const { service: products, productModel } = setup();
      const saved = await products.create(merchantId, service);
      expect(productModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "SERVICE",
          durationMinutes: 240,
          gapMinutes: 0,
          bookingStatus: "BOOKABLE",
        }),
      );
      expect(saved.kind).toBe("SERVICE");
    });

    it("needs to know how long a service takes", async () => {
      const { service: products } = setup();
      await expect(
        products.create(merchantId, { ...service, durationMinutes: undefined }),
      ).rejects.toThrow("Set how long the service takes");
    });

    it("keeps stock and weight off services", async () => {
      const { service: products } = setup();
      await expect(
        products.create(merchantId, { ...service, weightKg: 1 }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        products.create(merchantId, {
          ...service,
          stock: [{ spotId: String(new Types.ObjectId()), quantity: 2 }],
        }),
      ).rejects.toThrow("Services don't have stock or weight");
    });

    it("keeps the deposit at or below the price", async () => {
      const { service: products } = setup();
      await expect(
        products.create(merchantId, { ...service, depositAmount: 40_000 }),
      ).rejects.toThrow("The deposit can't be more than the price");
    });

    it("lets a quote-first service have a deposit without a price", async () => {
      const { service: products, productModel } = setup();
      await products.create(merchantId, {
        ...service,
        price: 0,
        depositAmount: 20_000,
        bookingStatus: "QUOTE_FIRST",
      });
      expect(productModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ bookingStatus: "QUOTE_FIRST" }),
      );
    });

    it("keeps service fields off items", async () => {
      const { service: products } = setup();
      await expect(
        products.create(merchantId, {
          name: "Tote",
          price: 8000,
          categoryId: String(categoryId),
          durationMinutes: 30,
        } as CreateProductDto),
      ).rejects.toThrow("Only services take bookings");
    });
  });

  describe("update", () => {
    it("checks service rules against the saved service", async () => {
      const { service: products } = setup("SERVICE");
      await expect(
        products.update(productId, merchantId, { weightKg: 2 }),
      ).rejects.toThrow("Services don't have stock or weight");
      await expect(
        products.update(productId, merchantId, { depositAmount: 50_000 }),
      ).rejects.toThrow("The deposit can't be more than the price");
    });

    it("saves a new duration and status on a service", async () => {
      const { service: products, productModel } = setup("SERVICE");
      await products.update(productId, merchantId, {
        durationMinutes: 60,
        bookingStatus: "PAUSED",
      });
      expect(productModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.anything(),
        {
          $set: expect.objectContaining({
            durationMinutes: 60,
            bookingStatus: "PAUSED",
          }),
        },
        expect.anything(),
      );
    });

    it("rejects service fields on a saved item", async () => {
      const { service: products } = setup();
      await expect(
        products.update(productId, merchantId, { durationMinutes: 60 }),
      ).rejects.toThrow("Only services take bookings");
    });
  });

  describe("lists", () => {
    it("lists items by default and services when asked", async () => {
      const { service: products, productModel } = setup();
      await products.findAll(merchantId);
      expect(productModel.find).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: { $ne: "SERVICE" } }),
      );
      await products.findAll(
        merchantId,
        undefined,
        undefined,
        false,
        "SERVICE",
      );
      expect(productModel.find).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: "SERVICE" }),
      );
    });

    it("counts only items on the products page categories", async () => {
      const { service: products, productModel } = setup();
      const aggregate = jest.fn().mockResolvedValue([]);
      Object.assign(productModel, { aggregate });
      await products.listCategories(merchantId);
      expect(aggregate).toHaveBeenCalledWith([
        {
          $match: expect.objectContaining({ kind: { $ne: "SERVICE" } }),
        },
        expect.anything(),
      ]);
      expect(productModel.countDocuments).toHaveBeenCalledWith(
        expect.objectContaining({ isArchived: true, kind: { $ne: "SERVICE" } }),
      );
    });

    it("keeps services out of the public catalogue and search for now", async () => {
      const { service: products, productModel, categoryModel } = setup();
      await products.findPublicCatalogue(merchantId);
      expect(categoryModel.find).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: { $ne: "SERVICE" } }),
      );
      expect(productModel.find).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: { $ne: "SERVICE" } }),
      );
      await products.discoverProducts({ page: 1, limit: 20 });
      expect(productModel.find).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: { $ne: "SERVICE" } }),
      );
    });
  });

  describe("categories", () => {
    it("puts a service only in a service category, and an item in an item one", async () => {
      const { service: products, categoryModel } = setup();
      await products.create(merchantId, service);
      expect(categoryModel.findOne).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: "SERVICE" }),
      );
      await products.create(merchantId, {
        name: "Tote",
        price: 8000,
        categoryId: String(categoryId),
      } as CreateProductDto);
      expect(categoryModel.findOne).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: { $ne: "SERVICE" } }),
      );
    });

    it("checks a moved service against service categories", async () => {
      const { service: products, categoryModel } = setup("SERVICE");
      await products.update(productId, merchantId, {
        categoryId: String(categoryId),
      });
      expect(categoryModel.findOne).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: "SERVICE" }),
      );
    });

    it("creates service categories when asked", async () => {
      const { service: products, categoryModel } = setup();
      const insertMany = jest.fn().mockResolvedValue([]);
      Object.assign(categoryModel, {
        find: jest.fn(() => ({
          sort: () => ({ limit: () => Promise.resolve([]) }),
        })),
        insertMany,
      });
      await products.createCategories(merchantId, {
        names: ["Hair"],
        kind: "SERVICE",
      });
      expect(insertMany).toHaveBeenCalledWith([
        expect.objectContaining({ name: "Hair", kind: "SERVICE" }),
      ]);
      await products.createCategories(merchantId, { names: ["Bags"] });
      expect(insertMany).toHaveBeenLastCalledWith([
        expect.objectContaining({ name: "Bags", kind: "ITEM" }),
      ]);
    });

    it("lists service categories with their service counts", async () => {
      const { service: products, productModel, categoryModel } = setup();
      const aggregate = jest.fn().mockResolvedValue([]);
      Object.assign(productModel, { aggregate });
      await products.listCategories(merchantId, undefined, "SERVICE");
      expect(categoryModel.find).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: "SERVICE" }),
      );
      expect(aggregate).toHaveBeenCalledWith([
        { $match: expect.objectContaining({ kind: "SERVICE" }) },
        expect.anything(),
      ]);
    });

    it("lists only item categories on the products page", async () => {
      const { service: products, productModel, categoryModel } = setup();
      Object.assign(productModel, {
        aggregate: jest.fn().mockResolvedValue([]),
      });
      await products.listCategories(merchantId);
      expect(categoryModel.find).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: { $ne: "SERVICE" } }),
      );
    });
  });
});
