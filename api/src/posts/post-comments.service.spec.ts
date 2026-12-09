import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { describeAuthor, PostCommentsService } from "./post-comments.service";

const queryOf = (value: unknown) => ({
  select: jest.fn().mockReturnThis(),
  sort: jest.fn().mockReturnThis(),
  limit: jest.fn().mockReturnThis(),
  populate: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockReturnValue(Promise.resolve(value)),
});

describe("describeAuthor", () => {
  it("shows a shop by its business name, image and city", () => {
    expect(
      describeAuthor({
        _id: new Types.ObjectId(),
        role: "merchant",
        fullName: "Ada Obi",
        businessName: "Honeydrop Pastries",
        businessImageUrl: "https://img/shop.jpg",
        mainAddress: { city: "Zaria", state: "Kaduna" },
      }),
    ).toMatchObject({
      name: "Honeydrop Pastries",
      imageUrl: "https://img/shop.jpg",
      location: "Zaria, Kaduna",
    });
  });

  it("shows a customer by name with no location", () => {
    expect(
      describeAuthor({
        _id: new Types.ObjectId(),
        role: "customer",
        fullName: "Marcus Test",
      }),
    ).toMatchObject({ name: "Marcus Test", location: undefined });
  });
});

describe("PostCommentsService", () => {
  const postId = new Types.ObjectId();
  const ownerId = new Types.ObjectId();
  const customerId = new Types.ObjectId().toString();
  const commentId = new Types.ObjectId();
  let commentModel: any;
  let postModel: any;
  let userModel: any;
  let firebaseService: any;
  let service: PostCommentsService;

  const customer = {
    _id: new Types.ObjectId(customerId),
    role: "customer",
    fullName: "Marcus Test",
  };

  beforeEach(() => {
    commentModel = {
      find: jest.fn().mockReturnValue(queryOf([])),
      countDocuments: jest.fn().mockReturnValue(Promise.resolve(0)),
      create: jest.fn().mockReturnValue(Promise.resolve({ _id: commentId })),
      findById: jest.fn().mockReturnValue(
        queryOf({
          _id: commentId,
          text: "say is we love it!",
          createdAt: new Date(),
          authorId: customer,
        }),
      ),
      findOne: jest.fn(),
      deleteOne: jest.fn().mockReturnValue(Promise.resolve({})),
    };
    postModel = {
      findOne: jest
        .fn()
        .mockReturnValue(queryOf({ _id: postId, merchantId: ownerId })),
    };
    userModel = {
      findById: jest
        .fn()
        .mockReturnValue(queryOf({ fcmTokens: ["owner-token"] })),
    };
    firebaseService = {
      sendPushNotification: jest.fn().mockReturnValue(Promise.resolve()),
    };
    service = new PostCommentsService(
      commentModel,
      postModel,
      userModel,
      firebaseService,
    );
  });

  it("adds a comment and tells the post's owner", async () => {
    const comment = await service.create(
      String(postId),
      customerId,
      "say is we love it!",
    );

    expect(commentModel.create).toHaveBeenCalledWith({
      postId,
      authorId: new Types.ObjectId(customerId),
      text: "say is we love it!",
    });
    expect(comment).toMatchObject({
      text: "say is we love it!",
      author: { name: "Marcus Test" },
      canDelete: true,
    });
    expect(firebaseService.sendPushNotification).toHaveBeenCalledWith(
      ["owner-token"],
      "New comment on your post",
      "Marcus Test: say is we love it!",
      { type: "post_comment", postId: String(postId) },
    );
  });

  it("does not notify the owner about their own comment", async () => {
    await service.create(String(postId), String(ownerId), "Thanks!");

    expect(firebaseService.sendPushNotification).not.toHaveBeenCalled();
  });

  it("keeps the comment when the push fails", async () => {
    firebaseService.sendPushNotification.mockReturnValue(
      Promise.reject(new Error("FCM down")),
    );

    await expect(
      service.create(String(postId), customerId, "Hello"),
    ).resolves.toMatchObject({ text: "say is we love it!" });
  });

  it("refuses comments on drafts and unknown posts", async () => {
    postModel.findOne.mockReturnValue(queryOf(null));

    await expect(
      service.create(String(postId), customerId, "Hello"),
    ).rejects.toThrow(NotFoundException);
    expect(commentModel.create).not.toHaveBeenCalled();
  });

  it("lets a viewer delete only their own comments, or any as post owner", async () => {
    commentModel.find.mockReturnValue(
      queryOf([
        { _id: commentId, text: "mine", authorId: customer },
        {
          _id: new Types.ObjectId(),
          text: "theirs",
          authorId: { ...customer, _id: new Types.ObjectId() },
        },
      ]),
    );

    const asCustomer = await service.list(String(postId), customerId);
    const asOwner = await service.list(String(postId), String(ownerId));

    expect(asCustomer.data.map((comment) => comment.canDelete)).toEqual([
      true,
      false,
    ]);
    expect(asOwner.data.map((comment) => comment.canDelete)).toEqual([
      true,
      true,
    ]);
  });

  it("deletes your own comment", async () => {
    commentModel.findOne.mockReturnValue(
      queryOf({ _id: commentId, authorId: new Types.ObjectId(customerId) }),
    );

    await expect(
      service.remove(String(postId), String(commentId), customerId),
    ).resolves.toEqual({ deleted: true });
    expect(commentModel.deleteOne).toHaveBeenCalledWith({ _id: commentId });
  });

  it("lets the post's owner delete any comment on it", async () => {
    commentModel.findOne.mockReturnValue(
      queryOf({ _id: commentId, authorId: new Types.ObjectId(customerId) }),
    );

    await expect(
      service.remove(String(postId), String(commentId), String(ownerId)),
    ).resolves.toEqual({ deleted: true });
  });

  it("refuses to delete someone else's comment", async () => {
    commentModel.findOne.mockReturnValue(
      queryOf({ _id: commentId, authorId: new Types.ObjectId() }),
    );

    await expect(
      service.remove(String(postId), String(commentId), customerId),
    ).rejects.toThrow(ForbiddenException);
    expect(commentModel.deleteOne).not.toHaveBeenCalled();
  });
});
