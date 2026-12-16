import { NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { PostsService } from "./posts.service";

describe("PostsService.followingFeed", () => {
  const userId = new Types.ObjectId();
  const shopA = new Types.ObjectId();
  const shopB = new Types.ObjectId();

  const build = (user: unknown, posts: unknown[] = []) => {
    const postChain = {
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(posts),
    };
    const postModel = { find: jest.fn().mockReturnValue(postChain) };
    const userChain = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(user),
    };
    const userModel = { findById: jest.fn().mockReturnValue(userChain) };
    const service = new PostsService(
      postModel as any,
      {} as any,
      userModel as any,
      {} as any,
      {} as any,
    );
    return { service, postModel, postChain };
  };

  it("returns published posts from the customer's saved shops, newest first", async () => {
    const { service, postModel, postChain } = build(
      { favoriteMerchants: [shopA, shopB] },
      [
        {
          _id: new Types.ObjectId(),
          status: "PUBLISHED",
          caption: "Fresh bread",
          merchantId: { _id: shopA, businessName: "Honeydrop Pastries" },
          productIds: [],
        },
      ],
    );

    const result = await service.followingFeed(String(userId));

    expect(postModel.find).toHaveBeenCalledWith({
      status: "PUBLISHED",
      merchantId: { $in: [shopA, shopB] },
    });
    expect(postChain.sort).toHaveBeenCalledWith({
      publishedAt: -1,
      createdAt: -1,
    });
    expect(result.meta).toMatchObject({ total: 1, mode: "following" });
    expect(result.data[0]).toMatchObject({
      caption: "Fresh bread",
      merchant: { businessName: "Honeydrop Pastries" },
    });
  });

  it("returns an empty feed without a query when no shops are saved", async () => {
    const { service, postModel } = build({ favoriteMerchants: [] });

    const result = await service.followingFeed(String(userId));

    expect(postModel.find).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      data: [],
      meta: { total: 0, mode: "following" },
    });
  });

  it("returns not found when the user is missing", async () => {
    const { service } = build(null);

    await expect(service.followingFeed(String(userId))).rejects.toThrow(
      NotFoundException,
    );
  });
});
