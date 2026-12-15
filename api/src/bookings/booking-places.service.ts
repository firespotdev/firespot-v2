import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Spot, type SpotDocument } from "../schemas/spot.schema";
import { shopPlace, type MainAddress } from "./booking-view";

export type ShopPlace = ReturnType<typeof shopPlace>;

interface ShopAddress {
  id: string;
  mainAddress?: MainAddress | null;
}

type SpotAddress = MainAddress & { merchantId: Types.ObjectId };

/**
 * Where a shop is, picked the way its public page picks it: the first active
 * spot (primary first, then oldest), else the address from shop signup.
 */
@Injectable()
export class BookingPlacesService {
  constructor(
    @InjectModel(Spot.name) private readonly spotModel: Model<SpotDocument>,
  ) {}

  async forShop(
    id: string,
    mainAddress?: MainAddress | null,
  ): Promise<ShopPlace> {
    const found = await this.forShops([{ id, mainAddress }]);
    return found.get(id) ?? shopPlace(mainAddress);
  }

  async forShops(shops: ShopAddress[]): Promise<Map<string, ShopPlace>> {
    if (shops.length === 0) return new Map();
    const spots = await this.spotModel
      .find({
        merchantId: { $in: shops.map((shop) => new Types.ObjectId(shop.id)) },
        isActive: true,
      })
      .select("merchantId address city state")
      .sort({ isPrimary: -1, createdAt: 1 })
      .lean<SpotAddress[]>()
      .exec();
    const firstSpot = new Map<string, SpotAddress>();
    for (const spot of spots) {
      const id = String(spot.merchantId);
      if (!firstSpot.has(id)) firstSpot.set(id, spot);
    }
    return new Map(
      shops.map((shop) => [
        shop.id,
        shopPlace(firstSpot.get(shop.id) ?? shop.mainAddress),
      ]),
    );
  }
}
