/**
 * Place types a shop can pick, grouped as the customer Explore page shows
 * them. Shops are counted per type there and filtered by type in search.
 */
export const PLACE_TYPE_GROUPS = [
  {
    title: "Food & Drink",
    types: [
      "Restaurants",
      "Cafes",
      "Bakeries",
      "Fast Food",
      "Takeout",
      "Delivery",
    ],
  },
  {
    title: "Things to do",
    types: [
      "Parks",
      "Gyms",
      "Art",
      "Attractions",
      "Nightlife",
      "Live music",
      "Movies",
      "Museums",
    ],
  },
  {
    title: "Shopping",
    types: [
      "Groceries",
      "Clothing",
      "Beauty",
      "Electronics",
      "Car dealers",
      "Malls",
      "Home",
      "Sports",
      "Supermarket",
      "Convenience",
    ],
  },
  {
    title: "Services",
    types: [
      "Hotels",
      "Charging stations",
      "Beauty salons",
      "Petrol stations",
      "Car rentals",
      "Hospitals",
      "Car wash",
      "Libraries",
      "Drycleaning",
      "Pharmacies",
    ],
  },
] as const;

export const PLACE_TYPES: string[] = PLACE_TYPE_GROUPS.flatMap((group) => [
  ...group.types,
]);
