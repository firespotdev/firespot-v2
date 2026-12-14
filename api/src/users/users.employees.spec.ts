jest.mock("nanoid", () => ({ customAlphabet: () => () => "test-slug" }));

import { ValidationPipe } from "@nestjs/common";
import { UpdateEmployeeSetupDto } from "./dto/shop-setup.dto";
import { UsersService } from "./users.service";

describe("Employee roster for bookings", () => {
  const userModel = { findById: jest.fn() };
  const args = Array.from({ length: 11 }, () => ({}));
  args[0] = userModel;
  const service = new (
    UsersService as unknown as new (...deps: unknown[]) => UsersService
  )(...args);
  const pipe = new ValidationPipe({ transform: true, whitelist: true });
  const validate = (value: unknown) =>
    pipe.transform(value, {
      type: "body",
      metatype: UpdateEmployeeSetupDto,
    }) as Promise<UpdateEmployeeSetupDto>;

  const ada = {
    name: "Ada Okeke",
    phoneNumber: "+2348030000001",
    source: "contacts",
  };

  const owner = () => ({
    role: "merchant",
    planTier: "PROMAX",
    planStatus: "active",
    fullPhoneNumber: "+2348000000000",
    save: jest.fn().mockResolvedValue(undefined),
  });

  it("saves each person's role and whether they take bookings", async () => {
    const user = owner();
    userModel.findById.mockResolvedValue(user);
    const dto = await validate({
      employeeCount: 2,
      staff: [{ ...ada, role: " Stylist ", takesBookings: true }],
    });

    await service.updateEmployeeSetup("merchant-id", dto);

    const saved = (
      user as unknown as {
        employeeSetup: { staff: Array<Record<string, unknown>> };
      }
    ).employeeSetup;
    expect(saved.staff[0]).toMatchObject({
      role: "Stylist",
      takesBookings: true,
    });
  });

  it("treats a person with no setting as not taking bookings", async () => {
    const user = owner();
    userModel.findById.mockResolvedValue(user);
    const dto = await validate({ employeeCount: 2, staff: [ada] });

    await service.updateEmployeeSetup("merchant-id", dto);

    const saved = (
      user as unknown as {
        employeeSetup: { staff: Array<Record<string, unknown>> };
      }
    ).employeeSetup;
    expect(saved.staff[0]).toMatchObject({ takesBookings: false });
  });

  it("accepts people typed in by hand", async () => {
    const user = owner();
    userModel.findById.mockResolvedValue(user);
    const dto = await validate({
      employeeCount: 2,
      staff: [{ ...ada, source: "manual" }],
    });

    await service.updateEmployeeSetup("merchant-id", dto);

    const saved = (
      user as unknown as {
        employeeSetup: { staff: Array<Record<string, unknown>> };
      }
    ).employeeSetup;
    expect(saved.staff[0]).toMatchObject({ source: "manual" });
  });

  it("rejects a role longer than 40 characters", async () => {
    await expect(
      validate({
        employeeCount: 2,
        staff: [{ ...ada, role: "x".repeat(41) }],
      }),
    ).rejects.toBeDefined();
  });
});
