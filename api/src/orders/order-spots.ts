import { Model, Types } from "mongoose";
import { Spot } from "../schemas/spot.schema";
import { publicSpotAddress, SpotAddress } from "../spots/spot-address";
import type { OrderPlace } from "./order-view";

type SpotRow = SpotAddress & {
  _id: Types.ObjectId;
  name: string;
  location?: string;
};

const FIELDS = "name address city state location";

/** Street, city and state; spots saved before those parts keep the area as free text. */
function streetAddress(spot: SpotRow): string {
  if (spot.city || spot.state) return publicSpotAddress(spot).address;
  return [spot.address, spot.location]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
}

/** Each order's pickup spot: its name and the street address maps can find. */
export async function orderSpots(
  spotModel: Model<Spot>,
  ids: Array<Types.ObjectId | undefined>,
): Promise<Map<string, OrderPlace>> {
  const wanted = ids.filter((id): id is Types.ObjectId => Boolean(id));
  if (wanted.length === 0) return new Map();
  const spots = await spotModel
    .find({ _id: { $in: wanted } })
    .select(FIELDS)
    .lean<SpotRow[]>()
    .exec();
  return new Map(
    spots.map((spot) => {
      const street = spot.address ? streetAddress(spot) : "";
      const place: OrderPlace = street
        ? { spotName: spot.name, spotAddress: street }
        : { spotName: spot.name };
      return [String(spot._id), place];
    }),
  );
}
