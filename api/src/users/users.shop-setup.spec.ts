jest.mock("nanoid", () => ({ customAlphabet: () => () => "test-slug" }));

import { Types } from "mongoose";
import { UsersService } from "./users.service";

describe("Shop setup checklist", () => {
  const userModel = { findById: jest.fn() };
  const productModel = { countDocuments: jest.fn().mockResolvedValue(0) };
  const qrKitModel = { countDocuments: jest.fn().mockResolvedValue(0) };
  const supplierModel = { countDocuments: jest.fn() };
  const service = new UsersService(
    userModel as unknown as ConstructorParameters<typeof UsersService>[0],
    qrKitModel as unknown as ConstructorParameters<typeof UsersService>[1],
    productModel as unknown as ConstructorParameters<typeof UsersService>[2],
    {} as ConstructorParameters<typeof UsersService>[3],
    {} as ConstructorParameters<typeof UsersService>[4],
    {} as ConstructorParameters<typeof UsersService>[5],
    {} as ConstructorParameters<typeof UsersService>[6],
    {} as ConstructorParameters<typeof UsersService>[7],
    {} as ConstructorParameters<typeof UsersService>[8],
    {} as ConstructorParameters<typeof UsersService>[9],
    supplierModel as unknown as ConstructorParameters<typeof UsersService>[10],
  );

  const suppliersItem = async (supplierCount: number) => {
    userModel.findById.mockResolvedValue({
      _id: new Types.ObjectId(),
      role: "merchant",
    });
    supplierModel.countDocuments.mockResolvedValue(supplierCount);
    const setup = await service.getShopSetup("merchant-id");
    return {
      item: setup.items.find((entry) => entry.key === "suppliers"),
      total: setup.total,
    };
  };

  it("counts supplier contacts as a setup step", async () => {
    const before = await suppliersItem(0);
    expect(before.item).toEqual({
      key: "suppliers",
      done: false,
      locked: false,
    });

    const after = await suppliersItem(1);
    expect(after.item).toMatchObject({ done: true, locked: false });
    expect(after.total).toBe(before.total);
  });

  it("checks suppliers only for the signed-in merchant", async () => {
    await suppliersItem(0);
    expect(supplierModel.countDocuments).toHaveBeenCalledWith({
      merchantId: expect.any(Types.ObjectId),
    });
  });

  describe("bookings", () => {
    const appointment = {
      bookingType: "APPOINTMENT",
      attendanceMode: "JUST_ME",
    };
    const bookingsItem = async (
      planTier: string,
      opts: { appointment?: unknown; serviceCount?: number } = {},
    ) => {
      userModel.findById.mockResolvedValue({
        _id: new Types.ObjectId(),
        role: "merchant",
        planTier,
        planStatus: "active",
        activeHoursSetup: opts.appointment
          ? { appointmentAndReservation: opts.appointment }
          : undefined,
      });
      supplierModel.countDocuments.mockResolvedValue(0);
      productModel.countDocuments.mockImplementation(
        async (filter: { kind?: unknown }) =>
          filter.kind === "SERVICE" ? (opts.serviceCount ?? 0) : 0,
      );
      const setup = await service.getShopSetup("merchant-id");
      return setup.items.find((entry) => entry.key === "bookings");
    };

    afterEach(() => productModel.countDocuments.mockResolvedValue(0));

    it("stays locked on Lite", async () => {
      expect(await bookingsItem("LITE")).toEqual({
        key: "bookings",
        done: false,
        locked: true,
      });
    });

    it("opens on Pro and Pro Max", async () => {
      expect(await bookingsItem("PRO")).toMatchObject({
        locked: false,
        done: false,
      });
      expect(await bookingsItem("PROMAX")).toMatchObject({ locked: false });
    });

    it("is done once there is a service and appointment setup", async () => {
      expect(
        await bookingsItem("PRO", { appointment, serviceCount: 0 }),
      ).toMatchObject({ done: false });
      expect(
        await bookingsItem("PRO", {
          appointment: { ...appointment, attendanceMode: undefined },
          serviceCount: 1,
        }),
      ).toMatchObject({ done: false });
      expect(
        await bookingsItem("PRO", { appointment, serviceCount: 1 }),
      ).toMatchObject({ done: true });
    });

    it("counts only live services, and only items as a first product", async () => {
      await bookingsItem("PRO");
      expect(productModel.countDocuments).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "SERVICE", isArchived: false }),
      );
      expect(productModel.countDocuments).toHaveBeenCalledWith(
        expect.objectContaining({ kind: { $ne: "SERVICE" } }),
      );
    });
  });
});
