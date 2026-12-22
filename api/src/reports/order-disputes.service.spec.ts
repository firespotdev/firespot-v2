import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { OrderDisputesService } from "./order-disputes.service";
import { isInDisputeWindow } from "./order-dispute-rules";

const HOUR = 60 * 60 * 1000;
const customerId = new Types.ObjectId().toString();
const merchantId = new Types.ObjectId();

const makeOrder = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  merchantId,
  customerUserId: new Types.ObjectId(customerId),
  sequence: 7,
  status: "completed",
  completedAt: new Date(Date.now() - 2 * HOUR),
  saleId: new Types.ObjectId(),
  total: 14400,
  ...overrides,
});

const makeReport = (overrides: Record<string, unknown> = {}) => {
  const report = {
    _id: new Types.ObjectId(),
    orderId: new Types.ObjectId(),
    merchantId,
    customerId: new Types.ObjectId(customerId),
    category: "wrong_or_missing_items",
    description: "The cologne was missing",
    status: "pending",
    replyBy: new Date(Date.now() + 20 * HOUR),
    reply: undefined as unknown,
    createdAt: new Date(),
    save: jest.fn(),
    ...overrides,
  };
  report.save.mockResolvedValue(report);
  return report;
};

// Mongoose queries are thenable and chain; this stands in for them.
const query = <T>(value: T) => {
  const promise = Promise.resolve(value) as Promise<T> & {
    select: () => typeof promise;
    sort: () => typeof promise;
    lean: () => typeof promise;
    exec: () => Promise<T>;
  };
  promise.select = () => promise;
  promise.sort = () => promise;
  promise.lean = () => promise;
  promise.exec = () => promise;
  return promise;
};

interface OrderUpdate {
  $set?: Record<string, unknown>;
  $push: { timeline: Record<string, unknown> };
}

/** The filter and update of the first updateOne call on the order model. */
const firstUpdate = (model: { updateOne: jest.Mock }) =>
  model.updateOne.mock.calls[0] as unknown as [
    Record<string, unknown>,
    OrderUpdate,
  ];

function setup(order: ReturnType<typeof makeOrder> | null = makeOrder()) {
  const reportModel = {
    findOne: jest.fn(() => query(null)),
    exists: jest.fn().mockResolvedValue(null),
    create: jest.fn((doc: Record<string, unknown>) =>
      Promise.resolve({ _id: new Types.ObjectId(), ...doc }),
    ),
  };
  const orderModel = {
    findOne: jest.fn(() => query(order)),
    findById: jest.fn(() =>
      query(order && { ...order, customerPhone: "+2348000000101" }),
    ),
    updateOne: jest.fn(() => query({ modifiedCount: 1 })),
  };
  const userModel = {
    findById: jest.fn((id: Types.ObjectId | string) =>
      query(
        String(id) === customerId
          ? { _id: id, fcmTokens: ["customer-token"] }
          : {
              _id: merchantId,
              businessName: "Aliyah Bada Stores",
              fcmTokens: ["token"],
            },
      ),
    ),
  };
  const sms = { sendSms: jest.fn().mockResolvedValue({ message_id: "m1" }) };
  const cloudinary = {
    uploadDocument: jest
      .fn()
      .mockResolvedValue({ url: "https://img/proof.jpg", publicId: "p1" }),
  };
  const firebase = {
    sendPushNotification: jest.fn().mockResolvedValue(undefined),
  };
  const service = new OrderDisputesService(
    reportModel as any,
    orderModel as any,
    userModel as any,
    cloudinary as any,
    firebase as any,
    sms as any,
  );
  return { service, reportModel, orderModel, firebase, cloudinary, sms };
}

const input = (orderId: Types.ObjectId) => ({
  orderId: String(orderId),
  category: "wrong_or_missing_items",
  description: "  The cologne was missing  ",
});

describe("order dispute rules", () => {
  it("opens for 48 hours after completion", () => {
    const now = new Date();
    const done = (hoursAgo: number) => ({
      status: "completed",
      completedAt: new Date(now.getTime() - hoursAgo * HOUR),
    });
    expect(isInDisputeWindow(done(47), now)).toBe(true);
    expect(isInDisputeWindow(done(49), now)).toBe(false);
    expect(isInDisputeWindow({ status: "on_the_way" }, now)).toBe(false);
  });
});

describe("OrderDisputesService.create", () => {
  it("opens a dispute with a 24 hour reply deadline and flags the order", async () => {
    const order = makeOrder();
    const { service, reportModel, orderModel, firebase } = setup(order);

    const before = Date.now();
    await service.create(customerId, input(order._id));

    const doc = reportModel.create.mock.calls[0][0];
    expect(doc).toMatchObject({
      orderId: order._id,
      saleId: order.saleId,
      merchantId,
      category: "wrong_or_missing_items",
      description: "The cologne was missing",
      status: "pending",
    });
    const replyBy = (doc.replyBy as Date).getTime();
    expect(replyBy).toBeGreaterThanOrEqual(before + 24 * HOUR);
    expect(replyBy).toBeLessThanOrEqual(Date.now() + 24 * HOUR);

    const [filter, update] = firstUpdate(orderModel);
    expect(filter).toEqual({ _id: order._id });
    expect(update.$set).toEqual({ disputed: true });
    expect(update.$push.timeline).toMatchObject({
      type: "dispute_opened",
      actor: { kind: "customer" },
      note: "Wrong or missing items",
    });
    expect(firebase.sendPushNotification).toHaveBeenCalled();
  });

  it("uploads the evidence photo", async () => {
    const order = makeOrder();
    const { service, reportModel, cloudinary } = setup(order);
    await service.create(customerId, input(order._id), Buffer.from("img"));
    expect(cloudinary.uploadDocument).toHaveBeenCalled();
    expect(reportModel.create.mock.calls[0][0]).toMatchObject({
      proofUrl: "https://img/proof.jpg",
      proofPublicId: "p1",
    });
  });

  it("refuses an order that isn't the customer's", async () => {
    const { service } = setup(null);
    await expect(
      service.create(customerId, input(new Types.ObjectId())),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("refuses an order that isn't completed", async () => {
    const order = makeOrder({ status: "on_the_way", completedAt: undefined });
    const { service, reportModel } = setup(order);
    await expect(
      service.create(customerId, input(order._id)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(reportModel.create).not.toHaveBeenCalled();
  });

  it("refuses after the 48 hour window", async () => {
    const order = makeOrder({ completedAt: new Date(Date.now() - 49 * HOUR) });
    const { service } = setup(order);
    await expect(service.create(customerId, input(order._id))).rejects.toThrow(
      "48 hours",
    );
  });

  it("refuses a second open dispute", async () => {
    const order = makeOrder();
    const { service, reportModel } = setup(order);
    reportModel.exists.mockResolvedValue({ _id: new Types.ObjectId() });
    await expect(
      service.create(customerId, input(order._id)),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("refuses a sale category the order screens don't offer", async () => {
    const order = makeOrder();
    const { service } = setup(order);
    await expect(
      service.create(customerId, {
        ...input(order._id),
        category: "merchant_unresponsive",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("OrderDisputesService.reply", () => {
  it("saves the shop's note and photo once, and adds it to the timeline", async () => {
    const report = makeReport();
    const { service, reportModel, orderModel } = setup();
    reportModel.findOne.mockReturnValue(query(report) as any);

    await service.reply(
      String(merchantId),
      String(report.orderId),
      "  Packed and signed for  ",
      Buffer.from("img"),
    );

    expect(report.reply).toMatchObject({
      note: "Packed and signed for",
      proofUrl: "https://img/proof.jpg",
    });
    expect(report.save).toHaveBeenCalled();
    const [, update] = firstUpdate(orderModel);
    expect(update.$push.timeline).toMatchObject({
      type: "dispute_replied",
      actor: { kind: "seller" },
    });
  });

  it("refuses when there is no open dispute", async () => {
    const { service } = setup();
    await expect(
      service.reply(String(merchantId), String(new Types.ObjectId()), "Proof"),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("refuses a second reply", async () => {
    const report = makeReport({ reply: { note: "Done", at: new Date() } });
    const { service, reportModel } = setup();
    reportModel.findOne.mockReturnValue(query(report) as any);
    await expect(
      service.reply(String(merchantId), String(report.orderId), "Again"),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("refuses after the reply deadline", async () => {
    const report = makeReport({ replyBy: new Date(Date.now() - HOUR) });
    const { service, reportModel } = setup();
    reportModel.findOne.mockReturnValue(query(report) as any);
    await expect(
      service.reply(String(merchantId), String(report.orderId), "Late"),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("OrderDisputesService.settle", () => {
  it("clears the flag and records the decision on the order", async () => {
    const report = makeReport({ status: "resolved", decision: "customer" });
    const { service, orderModel, firebase } = setup();

    await service.settle(report as any);

    const [filter, update] = firstUpdate(orderModel);
    expect(filter).toEqual({ _id: report.orderId });
    expect(update.$set).toEqual({ disputed: false });
    expect(update.$push.timeline).toMatchObject({
      type: "dispute_decided",
      actor: { kind: "firespot" },
      note: "customer",
    });
    expect(firebase.sendPushNotification).toHaveBeenCalled();
  });

  it("tells the customer the ruling in their favour, by push and SMS", async () => {
    const report = makeReport({ status: "resolved", decision: "customer" });
    const { service, firebase, sms } = setup();

    await service.settle(report as any);

    const body =
      "Firespot reviewed the evidence and ruled in your favour. Aliyah Bada Stores has been asked to make it right.";
    expect(firebase.sendPushNotification).toHaveBeenCalledWith(
      ["customer-token"],
      "Dispute resolved on order #007",
      body,
      {
        type: "report_updated",
        reportId: String(report._id),
        orderId: String(report.orderId),
      },
    );
    const [phone, text] = sms.sendSms.mock.calls[0] as [string, string];
    expect(phone).toBe("+2348000000101");
    expect(text).toContain(`Firespot: Dispute resolved on order #007. ${body}`);
    expect(text).toContain(`/dispute?reportId=${String(report._id)}`);
  });

  it("tells the customer when the shop wins", async () => {
    const report = makeReport({ status: "resolved", decision: "merchant" });
    const { service, sms } = setup();
    await service.settle(report as any);
    const [, text] = sms.sendSms.mock.calls[0] as [string, string];
    expect(text).toContain(
      "Firespot reviewed the evidence from both sides and ruled in Aliyah Bada Stores's favour.",
    );
  });

  it("keeps the decision when the SMS fails", async () => {
    const report = makeReport({ status: "resolved", decision: "customer" });
    const { service, sms, orderModel } = setup();
    sms.sendSms.mockRejectedValue(new Error("down"));
    await expect(service.settle(report as any)).resolves.toBeUndefined();
    expect(orderModel.updateOne).toHaveBeenCalled();
  });

  it("records a dispute the customer closed, without telling anyone", async () => {
    const report = makeReport({ status: "closed" });
    const { service, orderModel, firebase, sms } = setup();

    await service.settle(report as any);

    expect(sms.sendSms).not.toHaveBeenCalled();
    const [, update] = firstUpdate(orderModel);
    expect(update.$push.timeline).toMatchObject({
      type: "dispute_closed",
      actor: { kind: "customer" },
    });
    expect(firebase.sendPushNotification).not.toHaveBeenCalled();
  });

  it("does nothing for a sale report", async () => {
    const report = makeReport({ orderId: undefined, status: "resolved" });
    const { service, orderModel } = setup();
    await service.settle(report as any);
    expect(orderModel.updateOne).not.toHaveBeenCalled();
  });
});
