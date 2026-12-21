import axios from "axios";
import { ConfigService } from "@nestjs/config";
import { SmsService } from "./sms.service";

describe("SmsService mock delivery", () => {
  it("logs generic SMS instead of calling Termii when MOCK_OTP is true", async () => {
    const config = {
      get: jest.fn((key: string, fallback?: string) => {
        if (key === "MOCK_OTP") return "true";
        return fallback;
      }),
    };
    const log = jest.spyOn(console, "log").mockImplementation(() => undefined);
    const service = new SmsService(config as unknown as ConfigService);

    await expect(
      service.sendSms("+234 803 123 4567", "Test merchant alert"),
    ).resolves.toEqual({
      status: "mock_success",
      message_id: expect.stringMatching(/^mock-/) as unknown,
    });
    expect(log).toHaveBeenCalledWith("🔧 MOCK MODE: SMS request:", {
      to: "+234 803 123 4567",
      message: "Test merchant alert",
    });

    log.mockRestore();
  });
});

describe("SmsService.deliveryStatus", () => {
  const live = {
    get: jest.fn((key: string, fallback?: string) =>
      key === "TERMII_API_KEY" ? "key" : fallback,
    ),
  };
  const service = new SmsService(live as unknown as ConfigService);
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["Delivered", "delivered"],
    ["DELIVERED", "delivered"],
    ["Message Failed", "failed"],
    ["DND Active on Phone Number", "failed"],
    ["Rejected", "failed"],
    ["Expired", "failed"],
    ["Message Sent", "pending"],
  ])("reads %s as %s", async (status, expected) => {
    jest.spyOn(axios, "get").mockResolvedValue({
      data: [
        { message_id: "other", status: "Delivered" },
        { message_id: "m1", status },
      ],
    });
    expect(await service.deliveryStatus("m1")).toBe(expected);
  });

  it("is pending until the provider lists the message", async () => {
    jest.spyOn(axios, "get").mockResolvedValue({ data: [] });
    expect(await service.deliveryStatus("m1")).toBe("pending");
  });
});
