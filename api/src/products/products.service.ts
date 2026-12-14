import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Product, ProductDocument } from "../schemas/product.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { QRKit, QRKitDocument } from "../schemas/qrkit.schema";
import { Spot, SpotDocument } from "../schemas/spot.schema";
import {
  ProductCategory,
  ProductCategoryDocument,
} from "../schemas/product-category.schema";
import { CloudinaryService } from "../users/services/cloudinary.service";
import {
  CreateCategoriesDto,
  CreateProductDto,
  ProductStockDto,
  UpdateCategoryDto,
  UpdateProductDto,
} from "./dto/product.dto";
import { PublicDiscoveryQueryDto } from "../common/dto/public-discovery-query.dto";
import { ProductKind } from "../schemas/product.schema";
import {
  NOT_A_SERVICE,
  SavedKindFields,
  ofKind,
  assertKindFields,
  newProductKindFields,
} from "./service-rules";

const normaliseName = (value: string) => value.trim().replace(/\s+/g, " ");
const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface PublicProductRecord {
  _id: Types.ObjectId;
  name: string;
  description?: string;
  price: number;
  imageUrl?: string;
  merchantId: {
    _id: Types.ObjectId;
    businessName: string;
    merchantSlug?: string;
    businessImageUrl?: string;
    profilePhotoUrl?: string;
    businessIndustry?: string;
    mainAddress?: { state?: string; city?: string };
  };
}

type StoredStock =
  Array<{ spotId: Types.ObjectId; quantity: number }> | undefined;

/** Stock per location with plain string ids, as the apps read it. */
function serializeStock(stock: StoredStock) {
  return stock?.map((entry) => ({
    spotId: String(entry.spotId),
    quantity: entry.quantity,
  }));
}

@Injectable()
export class ProductsService {
  constructor(
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(ProductCategory.name)
    private categoryModel: Model<ProductCategoryDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(QRKit.name) private qrKitModel: Model<QRKitDocument>,
    @InjectModel(Spot.name) private spotModel: Model<SpotDocument>,
    private cloudinaryService: CloudinaryService,
  ) {}

  /**
   * Checks a stock list names each of the shop's own locations at most once,
   * and returns it ready to save.
   */
  private async stockToSave(
    merchantId: string,
    stock: ProductStockDto[] | undefined,
  ): Promise<Record<string, unknown>> {
    if (stock === undefined) return {};
    const ids = stock.map((entry) => entry.spotId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException("Each location can only appear once");
    }
    const owned = ids.length
      ? await this.spotModel
          .find({
            _id: { $in: ids.map((id) => new Types.ObjectId(id)) },
            merchantId: this.merchantObjectId(merchantId),
          })
          .select("_id")
          .lean<Array<{ _id: Types.ObjectId }>>()
      : [];
    if (owned.length !== ids.length) {
      throw new BadRequestException("Stock names a location that isn't yours");
    }
    return {
      stock: stock.map((entry) => ({
        spotId: new Types.ObjectId(entry.spotId),
        quantity: entry.quantity,
      })),
    };
  }

  private merchantObjectId(merchantId: string) {
    return new Types.ObjectId(merchantId);
  }

  /** The category, when it belongs to the shop and holds this kind. */
  private async assertCategory(
    merchantId: string,
    categoryId: string | undefined,
    kind: ProductKind,
  ): Promise<Types.ObjectId | undefined> {
    if (!categoryId) return undefined;
    const category = await this.categoryModel.findOne({
      _id: new Types.ObjectId(categoryId),
      merchantId: this.merchantObjectId(merchantId),
      ...ofKind(kind),
    });
    if (!category) throw new BadRequestException("Category not found");
    return category._id;
  }

  /** A discount's original price must sit above the price it discounts. */
  private assertCompareAtPrice(
    price: number,
    compareAtPrice: number | null | undefined,
  ) {
    if (compareAtPrice === null || compareAtPrice === undefined) return;
    if (compareAtPrice <= price) {
      throw new BadRequestException(
        "The original price must be higher than the selling price",
      );
    }
  }

  private validateOptions(
    dto: Pick<
      CreateProductDto,
      "options" | "variantPriceOverrides" | "excludedVariantKeys"
    >,
  ) {
    const options = dto.options || [];
    const optionIds = new Set<string>();
    const valueIds = new Set<string>();
    for (const option of options) {
      if (
        !option ||
        typeof option.id !== "string" ||
        typeof option.name !== "string" ||
        !Array.isArray(option.values)
      ) {
        throw new BadRequestException(
          "Each option must have an id, name, and values",
        );
      }
      const optionName = normaliseName(option.name).toLowerCase();
      if (!optionName || optionIds.has(option.id)) {
        throw new BadRequestException("Option names and ids must be unique");
      }
      optionIds.add(option.id);
      const seenValues = new Set<string>();
      for (const value of option.values) {
        if (
          !value ||
          typeof value.id !== "string" ||
          typeof value.value !== "string"
        ) {
          throw new BadRequestException(
            "Each option value must have an id and value",
          );
        }
        const normalizedValue = normaliseName(value.value).toLowerCase();
        if (
          !normalizedValue ||
          seenValues.has(normalizedValue) ||
          valueIds.has(value.id)
        ) {
          throw new BadRequestException("Option values must be unique");
        }
        seenValues.add(normalizedValue);
        valueIds.add(value.id);
      }
    }
    const validCombinationKeys = new Set(
      options.length
        ? options
            .reduce<Array<string[]>>(
              (all, option) =>
                all.flatMap((partial) =>
                  option.values.map((value) => [...partial, value.id]),
                ),
              [[]],
            )
            .map((ids) => ids.join("|"))
        : [],
    );
    for (const override of dto.variantPriceOverrides || []) {
      if (
        !override.optionValueIds.every((id) => valueIds.has(id)) ||
        override.optionValueIds.join("|") !== override.combinationKey ||
        !validCombinationKeys.has(override.combinationKey)
      ) {
        throw new BadRequestException(
          "A variant price override references an unknown combination",
        );
      }
    }
    for (const key of dto.excludedVariantKeys || []) {
      if (!validCombinationKeys.has(key)) {
        throw new BadRequestException(
          "An excluded variant references an unknown combination",
        );
      }
    }
  }

  private serialize(product: ProductDocument | any) {
    const object = product.toObject ? product.toObject() : product;
    const options = object.options || [];
    const combinations = options.length
      ? options.reduce(
          (result: Array<Array<{ id: string; value: string }>>, option: any) =>
            result.flatMap((partial) =>
              option.values.map((value: any) => [...partial, value]),
            ),
          [[]],
        )
      : [];
    const overrides = new Map<string, { price: number }>(
      (object.variantPriceOverrides || []).map((override: any) => [
        override.combinationKey,
        override,
      ]),
    );
    const excludedKeys = new Set<string>(object.excludedVariantKeys || []);
    return {
      ...object,
      stock: serializeStock(object.stock as StoredStock),
      variants: combinations
        .filter(
          (values) =>
            !excludedKeys.has(values.map((value) => value.id).join("|")),
        )
        .map((values) => {
          const optionValueIds = values.map((value) => value.id);
          const combinationKey = optionValueIds.join("|");
          const override = overrides.get(combinationKey);
          return {
            combinationKey,
            optionValueIds,
            label: values.map((value) => value.value).join(" / "),
            values,
            price: override?.price ?? object.price,
            hasPriceOverride: Boolean(override),
          };
        }),
    };
  }

  async create(
    merchantId: string,
    dto: CreateProductDto,
    imageFile?: Express.Multer.File,
  ) {
    this.validateOptions(dto);
    this.assertCompareAtPrice(dto.price, dto.compareAtPrice);
    const kindFields = newProductKindFields(dto);
    const categoryId = await this.assertCategory(
      merchantId,
      dto.categoryId,
      kindFields.kind,
    );
    const stock = await this.stockToSave(merchantId, dto.stock);
    const image = imageFile
      ? await this.cloudinaryService.uploadImage(
          imageFile.buffer,
          "firespot/products",
        )
      : undefined;
    const product = await this.productModel.create({
      ...dto,
      ...kindFields,
      ...stock,
      imageUrl: image?.url,
      name: normaliseName(dto.name),
      description: dto.description?.trim(),
      categoryId: categoryId!,
      merchantId: this.merchantObjectId(merchantId),
      isArchived: false,
    });
    return this.serialize(product);
  }

  async findAll(
    merchantId: string,
    search?: string,
    categoryId?: string,
    archived?: boolean,
    kind: ProductKind = "ITEM",
  ) {
    const query: Record<string, unknown> = {
      merchantId: this.merchantObjectId(merchantId),
      isArchived: Boolean(archived),
      ...ofKind(kind),
    };
    if (categoryId) query.categoryId = new Types.ObjectId(categoryId);
    if (search?.trim()) {
      query.$or = [
        { name: { $regex: search.trim(), $options: "i" } },
        { description: { $regex: search.trim(), $options: "i" } },
      ];
    }
    const products = await this.productModel
      .find(query)
      .populate("categoryId", "name")
      .sort({ name: 1 })
      .exec();
    return products.map((product) => this.serialize(product));
  }

  async findPublicCatalogue(merchantId: string) {
    if (!Types.ObjectId.isValid(merchantId)) {
      throw new NotFoundException("Merchant catalogue not found");
    }

    const merchantObjectId = this.merchantObjectId(merchantId);
    const [categories, products] = await Promise.all([
      this.categoryModel
        .find({ merchantId: merchantObjectId, ...NOT_A_SERVICE })
        .sort({ sortOrder: 1, name: 1 })
        .lean(),
      this.productModel
        .find({
          merchantId: merchantObjectId,
          isArchived: false,
          ...NOT_A_SERVICE,
        })
        .sort({ name: 1 })
        .exec(),
    ]);

    const productCounts = new Map<string, number>();
    for (const product of products) {
      const categoryId = String(product.categoryId || "");
      productCounts.set(categoryId, (productCounts.get(categoryId) || 0) + 1);
    }

    return {
      categories: categories.map((category) => ({
        _id: category._id,
        name: category.name,
        sortOrder: category.sortOrder,
        productCount: productCounts.get(String(category._id)) || 0,
      })),
      products: products.map((product) => {
        const serialized = this.serialize(product);
        return {
          _id: serialized._id,
          name: serialized.name,
          description: serialized.description,
          price: serialized.price,
          compareAtPrice: serialized.compareAtPrice ?? null,
          imageUrl: serialized.imageUrl,
          categoryId: serialized.categoryId,
          isArchived: false,
          options: serialized.options || [],
          variantPriceOverrides: serialized.variantPriceOverrides || [],
          excludedVariantKeys: serialized.excludedVariantKeys || [],
          variants: serialized.variants || [],
          createdAt: serialized.createdAt,
          updatedAt: serialized.updatedAt,
        };
      }),
    };
  }

  /**
   * Products by id for a customer's Saved page, in the order asked, each with
   * the shop that sells it and the serial its orders go through. Archived
   * items, and shops without an activated QR kit, are left out.
   */
  async findPublicByIds(ids: Types.ObjectId[]) {
    if (!ids.length) return [];
    const products = await this.productModel
      .find({ _id: { $in: ids }, isArchived: false, ...NOT_A_SERVICE })
      .populate("merchantId", "businessName")
      .exec();
    const merchantOf = (product: ProductDocument) =>
      product.merchantId as unknown as {
        _id: Types.ObjectId;
        businessName?: string;
      } | null;
    const kits = await this.qrKitModel
      .find({
        merchantId: {
          $in: products.map((p) => merchantOf(p)?._id).filter(Boolean),
        },
        activationStatus: "activated",
      })
      .select("merchantId serialNumber isDigital createdAt")
      .sort({ isDigital: -1, createdAt: 1 })
      .lean()
      .exec();
    const serialByMerchant = new Map<string, string>();
    for (const kit of kits) {
      const merchantId = String(kit.merchantId);
      if (!serialByMerchant.has(merchantId)) {
        serialByMerchant.set(merchantId, kit.serialNumber);
      }
    }
    const byId = new Map(
      products.map((product) => [String(product._id), product]),
    );

    return ids.flatMap((id) => {
      const product = byId.get(String(id));
      const merchant = product && merchantOf(product);
      const serialNumber =
        merchant && serialByMerchant.get(String(merchant._id));
      if (!product || !merchant || !serialNumber) return [];
      return [
        {
          product: { ...this.serialize(product), merchantId: merchant._id },
          merchant: {
            id: String(merchant._id),
            businessName: merchant.businessName,
            serialNumber,
          },
        },
      ];
    });
  }

  async discoverProducts(query: PublicDiscoveryQueryDto) {
    const search = query.search?.trim();
    const page = query.page || 1;
    const limit = query.limit || 20;
    const liveMerchantIds = await this.userModel
      .find({ role: "merchant", shopIsLive: true })
      .distinct("_id")
      .exec();
    const discoverableMerchantIds = await this.qrKitModel.distinct(
      "merchantId",
      {
        merchantId: { $in: liveMerchantIds },
        activationStatus: "activated",
      },
    );
    const filter: Record<string, unknown> = {
      merchantId: { $in: discoverableMerchantIds },
      isArchived: false,
      ...NOT_A_SERVICE,
    };

    if (search) {
      const pattern = new RegExp(escapeRegExp(search), "i");
      filter.$or = [{ name: pattern }, { description: pattern }];
    }

    const [productRecords, total] = await Promise.all([
      this.productModel
        .find(filter)
        .select("name description price imageUrl merchantId createdAt")
        .populate(
          "merchantId",
          "businessName merchantSlug businessImageUrl profilePhotoUrl businessIndustry mainAddress",
        )
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.productModel.countDocuments(filter).exec(),
    ]);
    const products = productRecords as unknown as PublicProductRecord[];
    const merchantIds = products
      .map((product) => product.merchantId?._id)
      .filter(Boolean);
    const qrKits = await this.qrKitModel
      .find({
        merchantId: { $in: merchantIds },
        activationStatus: "activated",
      })
      .select("merchantId serialNumber isDigital createdAt")
      .sort({ isDigital: -1, createdAt: 1 })
      .lean()
      .exec();
    const serialByMerchant = new Map<string, string>();
    for (const kit of qrKits) {
      const merchantId = String(kit.merchantId);
      if (!serialByMerchant.has(merchantId)) {
        serialByMerchant.set(merchantId, kit.serialNumber);
      }
    }

    return {
      data: products.flatMap((product) => {
        const serialNumber = serialByMerchant.get(
          String(product.merchantId._id),
        );
        if (!serialNumber) return [];

        return [
          {
            id: String(product._id),
            name: product.name,
            description: product.description,
            price: product.price,
            imageUrl: product.imageUrl,
            merchant: {
              id: String(product.merchantId._id),
              businessName: product.merchantId.businessName,
              merchantSlug: product.merchantId.merchantSlug,
              businessImageUrl:
                product.merchantId.businessImageUrl ||
                product.merchantId.profilePhotoUrl,
              businessIndustry: product.merchantId.businessIndustry,
              state: product.merchantId.mainAddress?.state,
              city: product.merchantId.mainAddress?.city,
              serialNumber,
            },
          },
        ];
      }),
      meta: {
        page,
        limit,
        total,
        lastPage: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Keeps price and compareAtPrice consistent on update. A new original price
   * is checked against the new or saved price; a new price alone drops a
   * saved original price it has caught up with, so no stale "discount" stays.
   */
  private async discountUpdate(
    id: string,
    merchantId: string,
    dto: UpdateProductDto,
  ): Promise<{ compareAtPrice?: null }> {
    const setsDiscount =
      dto.compareAtPrice !== undefined && dto.compareAtPrice !== null;
    const changesPriceOnly =
      dto.price !== undefined && dto.compareAtPrice === undefined;
    if (!setsDiscount && !changesPriceOnly) return {};

    const stored = await this.productModel
      .findOne({
        _id: new Types.ObjectId(id),
        merchantId: this.merchantObjectId(merchantId),
      })
      .select("price compareAtPrice")
      .lean();
    if (!stored) throw new NotFoundException("Product not found");

    if (setsDiscount) {
      this.assertCompareAtPrice(dto.price ?? stored.price, dto.compareAtPrice);
      return {};
    }
    const savedDiscount = stored.compareAtPrice;
    return savedDiscount !== null &&
      savedDiscount !== undefined &&
      savedDiscount <= dto.price!
      ? { compareAtPrice: null }
      : {};
  }

  /** Checks an update against the saved product's kind. */
  private async assertUpdateFitsKind(
    id: string,
    merchantId: string,
    dto: UpdateProductDto,
  ) {
    const saved = await this.productModel
      .findOne({
        _id: new Types.ObjectId(id),
        merchantId: this.merchantObjectId(merchantId),
      })
      .select("kind price bookingStatus depositAmount")
      .lean<SavedKindFields>();
    if (!saved) throw new NotFoundException("Product not found");
    const kind = saved.kind ?? "ITEM";
    assertKindFields(kind, dto, saved);
    return kind;
  }

  async update(
    id: string,
    merchantId: string,
    dto: UpdateProductDto,
    imageFile?: Express.Multer.File,
  ) {
    this.validateOptions(dto);
    const kind = await this.assertUpdateFitsKind(id, merchantId, dto);
    const discountClear = await this.discountUpdate(id, merchantId, dto);
    const categoryId = await this.assertCategory(
      merchantId,
      dto.categoryId,
      kind,
    );
    const stock = await this.stockToSave(merchantId, dto.stock);
    const image = imageFile
      ? await this.cloudinaryService.uploadImage(
          imageFile.buffer,
          "firespot/products",
        )
      : undefined;
    const data: Record<string, unknown> = {
      ...dto,
      ...discountClear,
      ...stock,
    };
    if (image) data.imageUrl = image.url;
    if (dto.name) data.name = normaliseName(dto.name);
    if (dto.description !== undefined)
      data.description = dto.description.trim();
    if (dto.categoryId !== undefined) data.categoryId = categoryId;
    const product = await this.productModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        merchantId: this.merchantObjectId(merchantId),
      },
      { $set: data },
      { returnDocument: "after" },
    );
    if (!product) throw new NotFoundException("Product not found");
    return this.serialize(product);
  }

  async archive(id: string, merchantId: string) {
    const product = await this.productModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        merchantId: this.merchantObjectId(merchantId),
      },
      { $set: { isArchived: true, archivedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!product) throw new NotFoundException("Product not found");
    return this.serialize(product);
  }

  async restore(id: string, merchantId: string, categoryId: string) {
    const saved = await this.productModel
      .findOne({
        _id: new Types.ObjectId(id),
        merchantId: this.merchantObjectId(merchantId),
      })
      .select("kind")
      .lean<{ kind?: ProductKind }>();
    if (!saved) throw new NotFoundException("Product not found");
    const category = await this.assertCategory(
      merchantId,
      categoryId,
      saved.kind ?? "ITEM",
    );
    const product = await this.productModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        merchantId: this.merchantObjectId(merchantId),
      },
      {
        $set: {
          isArchived: false,
          archivedAt: undefined,
          categoryId: category,
        },
      },
      { returnDocument: "after" },
    );
    if (!product) throw new NotFoundException("Product not found");
    return this.serialize(product);
  }

  async createCategories(merchantId: string, dto: CreateCategoriesDto) {
    const names = [...new Set(dto.names.map(normaliseName).filter(Boolean))];
    if (!names.length)
      throw new BadRequestException("Enter at least one category name");
    const merchantObjectId = this.merchantObjectId(merchantId);
    const kind = dto.kind ?? "ITEM";
    const existing = await this.categoryModel
      .find({ merchantId: merchantObjectId, ...ofKind(kind) })
      .sort({ sortOrder: -1 })
      .limit(1);
    const startOrder = existing[0]?.sortOrder ?? -1;
    try {
      return await this.categoryModel.insertMany(
        names.map((name, index) => ({
          merchantId: merchantObjectId,
          name,
          kind,
          sortOrder: startOrder + index + 1,
        })),
      );
    } catch (error: any) {
      if (error?.code === 11000)
        throw new BadRequestException(
          "A category with that name already exists",
        );
      throw error;
    }
  }

  async listCategories(
    merchantId: string,
    search?: string,
    kind: ProductKind = "ITEM",
  ) {
    const merchantObjectId = this.merchantObjectId(merchantId);
    const categoryQuery: Record<string, unknown> = {
      merchantId: merchantObjectId,
      ...ofKind(kind),
    };
    if (search?.trim())
      categoryQuery.name = { $regex: search.trim(), $options: "i" };
    const categories = await this.categoryModel
      .find(categoryQuery)
      .sort({ sortOrder: 1, name: 1 })
      .lean();
    const counts = await this.productModel.aggregate([
      {
        $match: {
          merchantId: merchantObjectId,
          isArchived: false,
          ...ofKind(kind),
        },
      },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
    ]);
    const countByCategory = new Map(
      counts.map((item) => [String(item._id), item.count]),
    );
    const archivedCount = await this.productModel.countDocuments({
      merchantId: merchantObjectId,
      isArchived: true,
      ...ofKind(kind),
    });
    return {
      categories: categories.map((category) => ({
        ...category,
        productCount: countByCategory.get(String(category._id)) || 0,
      })),
      archivedCount,
    };
  }

  async updateCategory(id: string, merchantId: string, dto: UpdateCategoryDto) {
    const category = await this.categoryModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        merchantId: this.merchantObjectId(merchantId),
      },
      { $set: { name: normaliseName(dto.name) } },
      { returnDocument: "after" },
    );
    if (!category) throw new NotFoundException("Category not found");
    return category;
  }

  async deleteCategory(id: string, merchantId: string) {
    const merchantObjectId = this.merchantObjectId(merchantId);
    const category = await this.categoryModel.findOneAndDelete({
      _id: new Types.ObjectId(id),
      merchantId: merchantObjectId,
    });
    if (!category) throw new NotFoundException("Category not found");
    const result = await this.productModel.updateMany(
      {
        merchantId: merchantObjectId,
        categoryId: category._id,
        isArchived: false,
      },
      { $set: { isArchived: true, archivedAt: new Date() } },
    );
    return { archivedProductCount: result.modifiedCount };
  }
}
