import { Types } from "mongoose";
import { orderSpots } from "./order-spots";

const wuse = {
  _id: new Types.ObjectId(),
  name: "Theatre of Dreams Wuse",
  address: "14 Aminu Kano Crescent",
  city: "Wuse",
  state: "FCT",
};
const old = {
  _id: new Types.ObjectId(),
  name: "Old shop",
  location: "Near the bank",
};

function spotModel(rows: unknown[]) {
  const find = jest.fn(() => ({
    select: () => ({ lean: () => ({ exec: () => Promise.resolve(rows) }) }),
  }));
  return { find };
}

describe("orderSpots", () => {
  it("gives each spot its name and street address", async () => {
    const places = await orderSpots(spotModel([wuse]) as never, [wuse._id]);
    expect(places.get(String(wuse._id))).toEqual({
      spotName: "Theatre of Dreams Wuse",
      spotAddress: "14 Aminu Kano Crescent, Wuse, FCT",
    });
  });

  it("adds the free-text area for spots saved before city and state", async () => {
    const legacy = {
      _id: new Types.ObjectId(),
      name: "Theatre of Dreams Wuse",
      address: "14 Aminu Kano Crescent",
      location: "Wuse 2, Abuja",
    };
    const places = await orderSpots(spotModel([legacy]) as never, [legacy._id]);
    expect(places.get(String(legacy._id))?.spotAddress).toBe(
      "14 Aminu Kano Crescent, Wuse 2, Abuja",
    );
  });

  it("leaves the address out when the spot has no street", async () => {
    const places = await orderSpots(spotModel([old]) as never, [old._id]);
    expect(places.get(String(old._id))).toEqual({ spotName: "Old shop" });
  });

  it("skips the lookup when no order has a spot", async () => {
    const model = spotModel([]);
    const places = await orderSpots(model as never, [undefined]);
    expect(places.size).toBe(0);
    expect(model.find).not.toHaveBeenCalled();
  });
});
