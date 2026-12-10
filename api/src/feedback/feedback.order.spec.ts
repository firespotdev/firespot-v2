import { Types } from "mongoose";
import { FeedbackService } from "./feedback.service";

describe("FeedbackService for orders", () => {
  const saleId = new Types.ObjectId();
  const merchantId = new Types.ObjectId();
  const customerId = new Types.ObjectId();

  const setup = ({
    sale = {},
    tier = "PRO",
    existing = null,
  }: {
    sale?: Record<string, unknown> | null;
    tier?: string;
    existing?: unknown;
  } = {}) => {
    const saleModel = {
      findOne: jest.fn().mockResolvedValue(
        sale === null
          ? null
          : {
              _id: saleId,
              merchantId,
              orderId: new Types.ObjectId(),
              customerUserId: customerId,
              customerName: "Omotola Adewale",
              recordedAt: new Date(),
              ...sale,
            },
      ),
    };
    const qrKitModel = { findOne: jest.fn() };
    const userModel = {
      findById: jest.fn().mockReturnValue({
        _id: merchantId,
        planTier: tier,
        planStatus: "paid",
        select: jest.fn().mockResolvedValue(null),
      }),
    };
    const feedbackModel = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockResolvedValue(existing),
      }),
      create: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    };
    const service = new FeedbackService(
      feedbackModel as never,
      saleModel as never,
      qrKitModel as never,
      userModel as never,
    );
    return { service, saleModel, qrKitModel, feedbackModel };
  };

  const eligibility = (service: FeedbackService, userId?: string) =>
    service.getEligibility(saleId.toString(), "", undefined, userId);

  it("lets the customer who placed the order rate it without a QR kit", async () => {
    const { service, saleModel, qrKitModel } = setup();
    await expect(eligibility(service, customerId.toString())).resolves.toEqual({
      eligible: true,
      reason: null,
    });
    expect(saleModel.findOne).toHaveBeenCalledWith({
      _id: saleId,
      orderId: { $exists: true },
      status: "CONFIRMED",
    });
    expect(qrKitModel.findOne).not.toHaveBeenCalled();
  });

  it("needs the signed-in customer who placed the order", async () => {
    const { service } = setup();
    await expect(eligibility(service)).resolves.toEqual({
      eligible: false,
      reason: "not_eligible",
    });
    await expect(
      eligibility(service, new Types.ObjectId().toString()),
    ).resolves.toEqual({ eligible: false, reason: "not_eligible" });
  });

  it("closes after two days and after one rating", async () => {
    const old = setup({
      sale: { recordedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000 - 1) },
    });
    await expect(
      eligibility(old.service, customerId.toString()),
    ).resolves.toEqual({ eligible: false, reason: "not_eligible" });
    const rated = setup({ existing: { _id: new Types.ObjectId() } });
    await expect(
      eligibility(rated.service, customerId.toString()),
    ).resolves.toEqual({ eligible: false, reason: "submitted" });
  });

  it("is off for shops without feedback on their plan", async () => {
    const { service } = setup({ tier: "FREE" });
    await expect(eligibility(service, customerId.toString())).resolves.toEqual({
      eligible: false,
      reason: "disabled",
    });
  });

  it("saves the rating against the order's sale with no QR kit", async () => {
    const { service, feedbackModel } = setup();
    await service.create(
      { saleId: saleId.toString(), rating: 4, comment: " Quick delivery " },
      undefined,
      customerId.toString(),
    );
    expect(feedbackModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        merchantId,
        qrKitId: undefined,
        saleId,
        rating: 4,
        comment: "Quick delivery",
        customerFingerprint: `user:${customerId.toString()}`,
      }),
    );
  });
});
