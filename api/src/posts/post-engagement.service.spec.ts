import { NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { PostEngagementService } from "./post-engagement.service";

const queryOf = (value: unknown) => ({
  select: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockReturnValue(Promise.resolve(value)),
});

describe("PostEngagementService", () => {
  const postId = new Types.ObjectId();
  const userId = new Types.ObjectId().toString();
  let repostModel: any;
  let commentModel: any;
  let postModel: any;
  let userModel: any;
  let service: PostEngagementService;

  beforeEach(() => {
    repostModel = {
      countDocuments: jest.fn().mockReturnValue(Promise.resolve(3)),
      exists: jest.fn().mockReturnValue(Promise.resolve({ _id: "r1" })),
      updateOne: jest.fn().mockReturnValue(Promise.resolve({})),
      deleteOne: jest.fn().mockReturnValue(Promise.resolve({})),
      deleteMany: jest.fn().mockReturnValue(Promise.resolve({})),
      aggregate: jest.fn().mockReturnValue(Promise.resolve([])),
    };
    commentModel = {
      countDocuments: jest.fn().mockReturnValue(Promise.resolve(5)),
      deleteMany: jest.fn().mockReturnValue(Promise.resolve({})),
    };
    postModel = {
      findOne: jest
        .fn()
        .mockReturnValue(
          queryOf({ _id: postId, merchantId: new Types.ObjectId() }),
        ),
    };
    userModel = {
      countDocuments: jest.fn().mockReturnValue(Promise.resolve(2)),
    };
    service = new PostEngagementService(
      repostModel,
      commentModel,
      postModel,
      userModel,
    );
  });

  it("counts saves, reposts and comments for a published post", async () => {
    const result = await service.engagement(String(postId), userId);

    expect(result).toEqual({
      saveCount: 2,
      repostCount: 3,
      commentCount: 5,
      reposted: true,
    });
    expect(userModel.countDocuments).toHaveBeenCalledWith({
      savedPosts: postId,
    });
    expect(postModel.findOne).toHaveBeenCalledWith({
      _id: postId,
      status: "PUBLISHED",
    });
  });

  it("keeps a single repost when the same person reposts twice", async () => {
    await service.repost(String(postId), userId);

    const [filter, update, options] = repostModel.updateOne.mock.calls[0];
    expect(filter).toEqual({
      postId,
      userId: new Types.ObjectId(userId),
    });
    expect(update).toEqual({ $setOnInsert: filter });
    expect(options).toEqual({ upsert: true });
  });

  it("undoes only this person's repost", async () => {
    repostModel.exists.mockReturnValue(Promise.resolve(null));

    const result = await service.undoRepost(String(postId), userId);

    expect(repostModel.deleteOne).toHaveBeenCalledWith({
      postId,
      userId: new Types.ObjectId(userId),
    });
    expect(result.reposted).toBe(false);
  });

  it("refuses drafts and unknown posts", async () => {
    postModel.findOne.mockReturnValue(queryOf(null));

    await expect(service.repost(String(postId), userId)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.engagement("not-an-id", userId)).rejects.toThrow(
      NotFoundException,
    );
    expect(repostModel.updateOne).not.toHaveBeenCalled();
  });

  it("removes a deleted post's reposts and comments", async () => {
    await service.removeForPost(postId);

    expect(repostModel.deleteMany).toHaveBeenCalledWith({ postId });
    expect(commentModel.deleteMany).toHaveBeenCalledWith({ postId });
  });
});
