jest.mock("nanoid", () => ({
  nanoid: () => "test-id",
  customAlphabet: () => () => "test-slug",
}));

import { Types } from "mongoose";
import { UsersService } from "./users.service";
import { PLACE_TYPE_GROUPS, PLACE_TYPES } from "./constants/place-types";

const liveIds = [new Types.ObjectId()];

function buildService(models: Record<string, unknown>) {
  const service = Object.create(UsersService.prototype) as UsersService;
  Object.assign(service, models);
  return service;
}

describe("place types", () => {
  it("lists the Explore groups in order with unique names per group", () => {
    expect(PLACE_TYPE_GROUPS.map((group) => group.title)).toEqual([
      "Food & Drink",
      "Things to do",
      "Shopping",
      "Services",
    ]);
    expect(PLACE_TYPES).toContain("Beauty salons");
    expect(PLACE_TYPES).toHaveLength(34);
  });
});

describe("UsersService.getPlaceTypes", () => {
  function setup(counts: unknown[]) {
    const aggregate = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(counts),
    });
    const qrKitModel = { distinct: jest.fn().mockResolvedValue(liveIds) };
    const service = buildService({ userModel: { aggregate }, qrKitModel });
    return { service, aggregate };
  }

  it("counts live shops per place type with a recent shop photo", async () => {
    const { service, aggregate } = setup([
      { _id: "Restaurants", count: 2, imageUrl: "https://img/r.jpg" },
      { _id: "Beauty salons", count: 1, imageUrl: null },
    ]);

    const result = await service.getPlaceTypes();

    const [pipeline] = aggregate.mock.calls[0];
    expect(pipeline[0].$match).toMatchObject({
      role: "merchant",
      shopIsLive: true,
      _id: { $in: liveIds },
      placeType: { $in: PLACE_TYPES },
    });
    expect(result.groups).toHaveLength(4);
    const food = result.groups[0];
    expect(food.types[0]).toEqual({
      name: "Restaurants",
      count: 2,
      imageUrl: "https://img/r.jpg",
    });
    expect(food.types[1]).toEqual({ name: "Cafes", count: 0 });
    const salons = result.groups[3].types.find(
      (type) => type.name === "Beauty salons",
    );
    expect(salons).toEqual({ name: "Beauty salons", count: 1 });
  });
});

describe("UsersService.discoverMerchants by place type", () => {
  it("only returns live shops of that place type", async () => {
    let captured: Record<string, unknown> = {};
    const chain = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };
    const userModel = {
      find: jest.fn((filter: Record<string, unknown>) => {
        captured = filter;
        return chain;
      }),
      countDocuments: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      }),
    };
    const qrKitModel = {
      distinct: jest.fn().mockResolvedValue(liveIds),
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      }),
    };
    const service = buildService({ userModel, qrKitModel });

    await service.discoverMerchants({
      placeType: "Beauty salons",
      page: 1,
      limit: 20,
    });

    expect(captured).toMatchObject({
      shopIsLive: true,
      placeType: "Beauty salons",
    });
  });
});

describe("UsersService.updateBusinessName with a place type", () => {
  function setup() {
    const user = {
      role: "merchant",
      businessName: "Old",
      placeType: undefined as string | undefined,
      save: jest.fn().mockResolvedValue(undefined),
    };
    const service = buildService({
      userModel: { findById: jest.fn().mockResolvedValue(user) },
    });
    return { service, user };
  }

  it("saves the place type with the name", async () => {
    const { service, user } = setup();

    const result = await service.updateBusinessName("u1", {
      businessName: "Aliyah Bada Stores",
      placeType: "Beauty salons",
    });

    expect(user.placeType).toBe("Beauty salons");
    expect(result).toEqual({
      businessName: "Aliyah Bada Stores",
      placeType: "Beauty salons",
    });
  });

  it("keeps the place type when none is sent", async () => {
    const { service, user } = setup();
    user.placeType = "Cafes";

    await service.updateBusinessName("u1", { businessName: "New" });

    expect(user.placeType).toBe("Cafes");
  });
});
