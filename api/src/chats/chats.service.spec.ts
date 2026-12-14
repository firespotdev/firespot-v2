import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { ChatsService } from "./chats.service";

const queryOf = (value: unknown) => ({
  select: jest.fn().mockReturnThis(),
  sort: jest.fn().mockReturnThis(),
  limit: jest.fn().mockReturnThis(),
  populate: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(value),
});

const customerId = new Types.ObjectId();
const merchantId = new Types.ObjectId();
const strangerId = new Types.ObjectId();
const conversationId = new Types.ObjectId();
const savedRecordId = new Types.ObjectId();

const conversation = (overrides: Record<string, unknown> = {}) => ({
  _id: conversationId,
  customerId,
  merchantId,
  lastMessage: null,
  customerUnread: 0,
  merchantUnread: 0,
  awaitingReplySince: null,
  merchantArchivedAt: null,
  ...overrides,
});

const shop = {
  _id: merchantId,
  businessName: "MedPlus Pharmacy",
  businessImageUrl: "https://img/medplus.jpg",
  verificationLevel: "PRO",
  planStatus: "verified",
};
const customer = {
  _id: customerId,
  fullName: "Marcus Test",
  fullPhoneNumber: "+2349039236809",
};

function setup(current = conversation()) {
  const conversationModel = {
    find: jest.fn().mockReturnValue(queryOf([current])),
    findById: jest.fn().mockReturnValue(queryOf(current)),
    findOneAndUpdate: jest.fn().mockReturnValue(queryOf(current)),
    updateOne: jest.fn().mockResolvedValue({}),
  };
  const messageModel = {
    create: jest.fn().mockImplementation((doc: Record<string, unknown>) =>
      Promise.resolve({
        ...doc,
        _id: new Types.ObjectId(),
        createdAt: new Date(),
        toObject: () => doc,
      }),
    ),
    findById: jest.fn().mockImplementation(() => queryOf(null)),
    find: jest.fn().mockReturnValue(queryOf([])),
  };
  const userModel = {
    find: jest
      .fn()
      .mockImplementation((filter: { _id: { $in: Types.ObjectId[] } }) =>
        queryOf(
          [shop, customer].filter((user) =>
            filter._id.$in.some((id) => String(id) === String(user._id)),
          ),
        ),
      ),
    exists: jest.fn().mockReturnValue(queryOf({ _id: merchantId })),
  };
  const merchantCustomerModel = {
    find: jest.fn().mockReturnValue(queryOf([])),
  };
  const postModel = { findOne: jest.fn().mockReturnValue(queryOf(null)) };
  const productModel = { findOne: jest.fn().mockReturnValue(queryOf(null)) };
  const cloudinaryService = {
    uploadDocument: jest
      .fn()
      .mockResolvedValue({ url: "https://img/photo.jpg", publicId: "p1" }),
    uploadEvidence: jest
      .fn()
      .mockResolvedValue({ url: "https://img/list.pdf", publicId: "f1" }),
  };
  const notifier = {
    emit: jest.fn(),
    push: jest.fn().mockResolvedValue(undefined),
  };

  const service = new ChatsService(
    conversationModel as any,
    messageModel as any,
    userModel as any,
    merchantCustomerModel as any,
    postModel as any,
    productModel as any,
    cloudinaryService as any,
    notifier as any,
  );
  return {
    service,
    conversationModel,
    messageModel,
    userModel,
    merchantCustomerModel,
    postModel,
    productModel,
    cloudinaryService,
    notifier,
  };
}

const conversationUpdate = (model: {
  updateOne: jest.Mock<unknown, unknown[]>;
}) =>
  model.updateOne.mock.calls[0][1] as {
    $set: Record<string, unknown>;
    $inc: Record<string, number>;
  };

describe("ChatsService access", () => {
  it("treats someone else's chat as missing", async () => {
    const { service } = setup();
    await expect(
      service.messages(String(conversationId), String(strangerId)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("won't let a shop message itself", async () => {
    const { service } = setup();
    await expect(
      service.openWithShop(String(merchantId), String(merchantId)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("only starts chats with real shops", async () => {
    const { service, userModel } = setup();
    userModel.exists.mockReturnValue(queryOf(null));
    await expect(
      service.openWithShop(String(customerId), String(merchantId)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("only lets the shop archive the customer record", async () => {
    const { service, conversationModel } = setup();
    await expect(
      service.archive(String(conversationId), String(customerId)),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await service.archive(String(conversationId), String(merchantId));
    expect(conversationModel.updateOne).toHaveBeenCalledWith(
      { _id: conversationId },
      { $set: { merchantArchivedAt: expect.any(Date) as Date } },
    );
  });
});

describe("ChatsService sending", () => {
  it("adds to the shop's unread count and starts the reply clock", async () => {
    const { service, conversationModel, notifier } = setup();
    await service.send(String(conversationId), String(customerId), {
      type: "text",
      text: "Hi, do you have Tylenol?",
    });

    const update = conversationUpdate(conversationModel);
    expect(update.$inc).toEqual({ merchantUnread: 1 });
    expect(update.$set.awaitingReplySince).toBeInstanceOf(Date);
    expect(update.$set.merchantArchivedAt).toBeNull();
    expect(update.$set.lastMessage).toMatchObject({
      text: "Hi, do you have Tylenol?",
    });
    expect(notifier.emit).toHaveBeenCalledWith(
      [customerId, merchantId],
      "chat.message",
      expect.objectContaining({ text: "Hi, do you have Tylenol?" }),
    );
    expect(notifier.push).toHaveBeenCalledWith(
      merchantId,
      "Marcus Test",
      "Hi, do you have Tylenol?",
      expect.objectContaining({ type: "chat_message", side: "shop" }),
    );
  });

  it("records how long the shop took to reply", async () => {
    const waitingSince = new Date(Date.now() - 5 * 60 * 1000);
    const { service, conversationModel, messageModel, notifier } = setup(
      conversation({ awaitingReplySince: waitingSince }),
    );
    await service.send(String(conversationId), String(merchantId), {
      type: "text",
      text: "Yes, we do",
    });

    const created = (messageModel.create.mock.calls as unknown[][])[0][0] as {
      responseSeconds: number;
    };
    expect(created.responseSeconds).toBeGreaterThanOrEqual(299);
    expect(created.responseSeconds).toBeLessThan(310);
    const update = conversationUpdate(conversationModel);
    expect(update.$inc).toEqual({ customerUnread: 1 });
    expect(update.$set.awaitingReplySince).toBeNull();
    expect(notifier.push).toHaveBeenCalledWith(
      customerId,
      "MedPlus Pharmacy",
      "Yes, we do",
      expect.objectContaining({ side: "customer" }),
    );
  });

  it("keeps the first unanswered time when a customer sends again", async () => {
    const waitingSince = new Date(Date.now() - 60_000);
    const { service, conversationModel } = setup(
      conversation({ awaitingReplySince: waitingSince }),
    );
    await service.send(String(conversationId), String(customerId), {
      type: "text",
      text: "Hello?",
    });
    expect(conversationUpdate(conversationModel).$set.awaitingReplySince).toBe(
      waitingSince,
    );
  });

  it("needs text for a text message and coordinates for a location", async () => {
    const { service } = setup();
    await expect(
      service.send(String(conversationId), String(customerId), {
        type: "text",
        text: "   ",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.send(String(conversationId), String(customerId), {
        type: "location",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("shows a location as Shared a location in the list", async () => {
    const { service, conversationModel } = setup();
    await service.send(String(conversationId), String(customerId), {
      type: "location",
      latitude: 6.6,
      longitude: 3.35,
    });
    expect(
      conversationUpdate(conversationModel).$set.lastMessage,
    ).toMatchObject({ type: "location", text: "Shared a location" });
  });

  it("rejects an enquiry about another shop's post", async () => {
    const { service, postModel } = setup();
    postModel.findOne.mockReturnValue(
      queryOf({ _id: new Types.ObjectId(), merchantId: strangerId }),
    );
    await expect(
      service.sendToShop(String(customerId), String(merchantId), {
        type: "text",
        text: "Is this available?",
        postId: String(new Types.ObjectId()),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("attaches the post to an enquiry about the shop's own post", async () => {
    const postId = new Types.ObjectId();
    const { service, postModel, messageModel } = setup();
    postModel.findOne.mockReturnValue(queryOf({ _id: postId, merchantId }));
    await service.sendToShop(String(customerId), String(merchantId), {
      type: "text",
      text: "Is this available?",
      postId: String(postId),
    });
    expect(messageModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ postId, text: "Is this available?" }),
    );
  });

  it("rejects an enquiry about an item that is not the shop's", async () => {
    const { service, productModel } = setup();
    await expect(
      service.sendToShop(String(customerId), String(merchantId), {
        type: "text",
        text: "Is it still available",
        productId: String(new Types.ObjectId()),
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(productModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ merchantId, isArchived: { $ne: true } }),
    );
  });

  it("attaches the item to an enquiry from its page", async () => {
    const productId = new Types.ObjectId();
    const { service, productModel, messageModel } = setup();
    productModel.findOne.mockReturnValue(
      queryOf({ _id: productId, merchantId }),
    );
    await service.sendToShop(String(customerId), String(merchantId), {
      type: "text",
      text: "Is it still available",
      productId: String(productId),
    });
    expect(messageModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ productId, text: "Is it still available" }),
    );
  });
});

describe("ChatsService uploads", () => {
  const file = (overrides: Partial<Express.Multer.File>) =>
    ({
      buffer: Buffer.from("x"),
      originalname: "photo.jpg",
      mimetype: "image/jpeg",
      size: 1024,
      ...overrides,
    }) as Express.Multer.File;

  it("rejects missing, unsupported and oversized files", async () => {
    const { service } = setup();
    const send = (upload?: Express.Multer.File) =>
      service.upload(String(conversationId), String(customerId), upload);
    await expect(send(undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      send(file({ mimetype: "application/x-msdownload" })),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(send(file({ size: 11 * 1024 * 1024 }))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it("sends photos as images and documents as files", async () => {
    const { service, cloudinaryService, messageModel } = setup();
    await service.upload(String(conversationId), String(customerId), file({}));
    await service.upload(
      String(conversationId),
      String(customerId),
      file({ originalname: "list.pdf", mimetype: "application/pdf" }),
    );
    expect(cloudinaryService.uploadDocument).toHaveBeenCalledTimes(1);
    expect(cloudinaryService.uploadEvidence).toHaveBeenCalledTimes(1);
    expect(
      (messageModel.create.mock.calls as Array<[{ type: string }]>).map(
        ([doc]) => doc.type,
      ),
    ).toEqual(["image", "file"]);
  });
});

describe("ChatsService list", () => {
  const withLast = conversation({
    lastMessage: {
      senderId: customerId,
      type: "text",
      text: "Same day delivery",
      createdAt: new Date(),
    },
    customerUnread: 2,
    merchantUnread: 1,
  });

  it("shows customers their shops with their own unread count", async () => {
    const { service } = setup(withLast);
    const [item] = await service.list(String(customerId), "customer");
    expect(item).toMatchObject({
      counterpart: { name: "MedPlus Pharmacy", verificationLevel: "PRO" },
      lastMessage: { preview: "Same day delivery", fromMe: true },
      unread: 2,
    });
  });

  it("shows shops their customers by saved name, hiding archived chats", async () => {
    const { service, conversationModel, merchantCustomerModel } =
      setup(withLast);
    merchantCustomerModel.find.mockReturnValue(
      queryOf([
        { _id: savedRecordId, userId: customerId, name: "Marcus (regular)" },
      ]),
    );
    const [item] = await service.list(String(merchantId), "shop");
    expect(conversationModel.find).toHaveBeenCalledWith(
      expect.objectContaining({ merchantArchivedAt: null }),
    );
    expect(item).toMatchObject({
      counterpart: {
        name: "Marcus (regular)",
        phoneNumber: "+2349039236809",
        profileId: String(savedRecordId),
      },
      unread: 1,
    });
  });

  it("searches by name or phone number", async () => {
    const { service } = setup(withLast);
    expect(await service.list(String(merchantId), "shop", "0903")).toHaveLength(
      1,
    );
    expect(
      await service.list(String(merchantId), "shop", "marcus"),
    ).toHaveLength(1);
    expect(
      await service.list(String(merchantId), "shop", "zainab"),
    ).toHaveLength(0);
  });
});

describe("ChatsService reading", () => {
  it("clears only the reader's unread count", async () => {
    const { service, conversationModel, notifier } = setup();
    await service.markRead(String(conversationId), String(merchantId));
    expect(conversationModel.updateOne).toHaveBeenCalledWith(
      { _id: conversationId },
      { $set: { merchantUnread: 0 } },
    );
    expect(notifier.emit).toHaveBeenCalledWith(
      [String(merchantId)],
      "chat.read",
      { conversationId: String(conversationId) },
    );
  });

  it("shows customers the shop's typical reply time", async () => {
    const { service, messageModel } = setup();
    messageModel.find.mockReturnValue(
      queryOf([
        { responseSeconds: 120 },
        { responseSeconds: 300 },
        { responseSeconds: 600 },
      ]),
    );
    const chat = await service.get(String(conversationId), String(customerId));
    expect(chat).toMatchObject({
      side: "customer",
      responseTime: "Typically responds in minutes",
    });
    const shopView = await service.get(
      String(conversationId),
      String(merchantId),
    );
    expect(shopView.responseTime).toBeNull();
  });
});
