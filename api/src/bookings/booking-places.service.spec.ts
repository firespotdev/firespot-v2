import type { Model } from "mongoose";
import { Types } from "mongoose";
import type { SpotDocument } from "../schemas/spot.schema";
import { BookingPlacesService } from "./booking-places.service";

const shopA = new Types.ObjectId();
const shopB = new Types.ObjectId();

/** A spot model whose find() returns these spots, in the order given. */
function places(spots: Array<Record<string, unknown>>) {
  const query = {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(spots),
  };
  const spotModel = { find: jest.fn().mockReturnValue(query) };
  const service = new BookingPlacesService(
    spotModel as unknown as Model<SpotDocument>,
  );
  return { service, spotModel, query };
}

describe("BookingPlacesService", () => {
  it("uses the shop's first active spot, primary first, as the shop page does", async () => {
    const { service, spotModel, query } = places([
      {
        merchantId: shopA,
        address: "4 Allen Avenue",
        city: "Ikeja",
        state: "Lagos",
      },
    ]);

    const place = await service.forShop(String(shopA), {
      address: "12 Admiralty Way",
      city: "Lekki Phase 1",
      state: "Lagos",
    });

    expect(place).toEqual({
      area: "Ikeja",
      address: "4 Allen Avenue, Ikeja, Lagos",
    });
    expect(spotModel.find).toHaveBeenCalledWith({
      merchantId: { $in: [shopA] },
      isActive: true,
    });
    expect(query.sort).toHaveBeenCalledWith({ isPrimary: -1, createdAt: 1 });
  });

  it("falls back to the address from shop signup when there are no spots", async () => {
    const { service } = places([]);

    const place = await service.forShop(String(shopA), {
      address: "12 Admiralty Way",
      city: "Lekki Phase 1",
      state: "Lagos",
    });

    expect(place).toEqual({
      area: "Lekki Phase 1",
      address: "12 Admiralty Way, Lekki Phase 1, Lagos",
    });
  });

  it("has no place when the shop saved neither", async () => {
    const { service } = places([]);

    expect(await service.forShop(String(shopA))).toEqual({
      area: undefined,
      address: undefined,
    });
  });

  it("finds places for several shops in one lookup, each its own first spot", async () => {
    const { service, spotModel } = places([
      { merchantId: shopA, address: "Primary", city: "Ikeja", state: "Lagos" },
      { merchantId: shopA, address: "Second", city: "Yaba", state: "Lagos" },
    ]);

    const found = await service.forShops([
      { id: String(shopA) },
      { id: String(shopB), mainAddress: { city: "Wuse", state: "Abuja" } },
    ]);

    expect(spotModel.find).toHaveBeenCalledTimes(1);
    expect(found.get(String(shopA))).toEqual({
      area: "Ikeja",
      address: "Primary, Ikeja, Lagos",
    });
    expect(found.get(String(shopB))).toEqual({
      area: "Wuse",
      address: "Wuse, Abuja",
    });
  });

  it("skips the lookup when there are no shops", async () => {
    const { service, spotModel } = places([]);

    expect((await service.forShops([])).size).toBe(0);
    expect(spotModel.find).not.toHaveBeenCalled();
  });
});
