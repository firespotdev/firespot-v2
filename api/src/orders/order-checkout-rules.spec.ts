import {
  CheckoutRuleError,
  checkoutChoices,
  priceLines,
  shoppingSpotOf,
  takesOrders,
  type CartLine,
  type PricingProduct,
  type PricingSpot,
} from "./order-checkout-rules";
import { withDefaults } from "./order-settings";

const MERCHANT = "m1";
const WUSE = "s-wuse";
const IKEJA = "s-ikeja";

const spots: PricingSpot[] = [
  {
    _id: IKEJA,
    name: "Ikeja",
    address: "23 Allen",
    isActive: true,
    isPrimary: false,
    pickupEnabled: true,
  },
  {
    _id: WUSE,
    name: "Wuse",
    address: "14 Aminu",
    isActive: true,
    isPrimary: true,
    pickupEnabled: true,
  },
];

const spritz: PricingProduct = {
  _id: "p1",
  merchantId: MERCHANT,
  name: "Sunset Spritz",
  price: 3500,
  isArchived: false,
  stock: [
    { spotId: WUSE, quantity: 3 },
    { spotId: IKEJA, quantity: 0 },
  ],
};

const shirt: PricingProduct = {
  _id: "p2",
  merchantId: MERCHANT,
  name: "Shirt",
  price: 10000,
  isArchived: false,
  options: [
    {
      id: "size",
      name: "Size",
      values: [
        { id: "s", value: "S" },
        { id: "l", value: "L" },
      ],
    },
  ],
  variantPriceOverrides: [{ combinationKey: "l", price: 12000 }],
  excludedVariantKeys: ["s"],
  stock: [
    { spotId: WUSE, quantity: 5 },
    { spotId: IKEJA, quantity: 5 },
  ],
};

const line = (
  productId: string,
  quantity: number,
  valueIds: string[] = [],
): CartLine => ({
  productId,
  quantity,
  valueIds,
});

describe("priceLines", () => {
  it("prices plain items and variants from the catalogue", () => {
    const priced = priceLines(
      [spritz, shirt],
      [line("p1", 2), line("p2", 1, ["l"])],
      MERCHANT,
    );
    expect(priced).toEqual([
      expect.objectContaining({
        productId: "p1",
        unitPrice: 3500,
        lineTotal: 7000,
        quantity: 2,
      }),
      expect.objectContaining({
        productId: "p2",
        unitPrice: 12000,
        lineTotal: 12000,
        variantLabel: "L",
      }),
    ]);
  });

  it("rejects another shop's product, archived ones and unknown ids", () => {
    expect(() =>
      priceLines(
        [{ ...spritz, merchantId: "other" }],
        [line("p1", 1)],
        MERCHANT,
      ),
    ).toThrow(CheckoutRuleError);
    expect(() =>
      priceLines([{ ...spritz, isArchived: true }], [line("p1", 1)], MERCHANT),
    ).toThrow(CheckoutRuleError);
    expect(() => priceLines([spritz], [line("nope", 1)], MERCHANT)).toThrow(
      CheckoutRuleError,
    );
  });

  it("rejects an incomplete or excluded variant", () => {
    expect(() => priceLines([shirt], [line("p2", 1)], MERCHANT)).toThrow(
      "Choose the options for Shirt",
    );
    expect(() => priceLines([shirt], [line("p2", 1, ["s"])], MERCHANT)).toThrow(
      "isn't available",
    );
  });

  it("rejects bad quantities and an empty cart", () => {
    expect(() => priceLines([spritz], [], MERCHANT)).toThrow(
      "Your order is empty",
    );
    expect(() => priceLines([spritz], [line("p1", 0)], MERCHANT)).toThrow(
      CheckoutRuleError,
    );
    expect(() => priceLines([spritz], [line("p1", 1.5)], MERCHANT)).toThrow(
      CheckoutRuleError,
    );
  });
});

describe("shoppingSpotOf", () => {
  it("is the primary active location, else the first active one", () => {
    expect(shoppingSpotOf(spots)?._id).toBe(WUSE);
    expect(
      shoppingSpotOf([spots[0], { ...spots[1], isActive: false }])?._id,
    ).toBe(IKEJA);
    expect(shoppingSpotOf([])).toBeUndefined();
  });
});

describe("takesOrders", () => {
  it("needs pickup on, or own delivery with at least one priced area", () => {
    const off = withDefaults({});
    expect(takesOrders(off)).toBe(false);
    expect(takesOrders(withDefaults({ storePickup: true }))).toBe(true);
    expect(takesOrders(withDefaults({ selfDelivery: true }))).toBe(false);
    const priced = withDefaults({
      selfDelivery: true,
      deliveryAreas: [{ id: "a", name: "A", fee: 1500 }],
    });
    expect(takesOrders(priced)).toBe(true);
  });
});

describe("checkoutChoices", () => {
  const settings = withDefaults({
    storePickup: true,
    selfDelivery: true,
    deliveryAreas: [
      { id: "mainland", name: "Lagos Mainland", fee: 2000 },
      { id: "island", name: "Lagos Island", fee: null },
    ],
  });

  it("lists priced areas and pickup locations with what each is missing", () => {
    const choices = checkoutChoices({
      settings,
      spots,
      products: [spritz, shirt],
      lines: [line("p1", 2), line("p2", 1, ["l"])],
    });
    expect(choices.shoppingSpot?._id).toBe(WUSE);
    expect(choices.delivery).toEqual({
      areas: [{ id: "mainland", name: "Lagos Mainland", fee: 2000 }],
      missing: [],
    });
    expect(choices.pickup).toEqual([
      { spotId: WUSE, name: "Wuse", address: "14 Aminu", missing: [] },
      {
        spotId: IKEJA,
        name: "Ikeja",
        address: "23 Allen",
        missing: ["Sunset Spritz"],
      },
    ]);
  });

  it("counts every variant of a product against that product's stock", () => {
    const choices = checkoutChoices({
      settings,
      spots,
      products: [shirt],
      lines: [line("p2", 3, ["l"]), line("p2", 3, ["l"])],
    });
    expect(choices.delivery?.missing).toEqual(["Shirt"]);
  });

  it("treats a product with no stock count as out of stock", () => {
    const choices = checkoutChoices({
      settings,
      spots,
      products: [{ ...spritz, stock: undefined }],
      lines: [line("p1", 1)],
    });
    expect(choices.delivery?.missing).toEqual(["Sunset Spritz"]);
  });

  it("leaves out what the shop has switched off", () => {
    const choices = checkoutChoices({
      settings: withDefaults({ storePickup: false, selfDelivery: false }),
      spots,
      products: [spritz],
      lines: [line("p1", 1)],
    });
    expect(choices.delivery).toBeNull();
    expect(choices.pickup).toEqual([]);
  });

  it("hides locations with pickup off or that are closed", () => {
    const choices = checkoutChoices({
      settings,
      spots: [{ ...spots[0], pickupEnabled: false }, spots[1]],
      products: [spritz],
      lines: [line("p1", 1)],
    });
    expect(choices.pickup.map((option) => option.spotId)).toEqual([WUSE]);
  });
});
