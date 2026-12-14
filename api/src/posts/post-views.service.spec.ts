import { NotFoundException } from "@nestjs/common";
import { Types } from "mongoose";
import { PostViewsService, NEW_POST_WINDOW_MS } from "./post-views.service";

const queryOf = (value: unknown) => ({
  select: jest.fn().mockReturnThis(),
  sort: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockReturnValue(Promise.resolve(value)),
});

describe("PostViewsService", () => {
  const viewerId = new Types.ObjectId().toString();
  const shopA = new Types.ObjectId();
  const shopB = new Types.ObjectId();
  let postModel: any;
  let viewModel: any;
  let service: PostViewsService;

  beforeEach(() => {
    postModel = { findOne: jest.fn(), find: jest.fn() };
    viewModel = {
      updateOne: jest.fn().mockReturnValue(Promise.resolve({})),
      find: jest.fn().mockReturnValue(queryOf([])),
    };
    service = new PostViewsService(postModel, viewModel);
  });

  describe("markViewed", () => {
    it("records one view per person per published post", async () => {
      const postId = new Types.ObjectId();
      postModel.findOne.mockReturnValue(
        queryOf({ _id: postId, merchantId: shopA }),
      );

      await service.markViewed(String(postId), viewerId);

      const [filter, update, options] = viewModel.updateOne.mock.calls[0];
      expect(filter).toEqual({
        postId,
        userId: new Types.ObjectId(viewerId),
      });
      expect(update.$setOnInsert).toMatchObject({ postId });
      expect(options).toEqual({ upsert: true });
    });

    it("rejects a draft or missing post", async () => {
      postModel.findOne.mockReturnValue(queryOf(null));

      await expect(
        service.markViewed(String(new Types.ObjectId()), viewerId),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(viewModel.updateOne).not.toHaveBeenCalled();
    });
  });

  describe("newPosts", () => {
    it("gives each author their newest post the viewer has not opened", async () => {
      const seen = new Types.ObjectId();
      const unseenOlder = new Types.ObjectId();
      const unseenB = new Types.ObjectId();
      // Newest first, as the query sorts.
      postModel.find.mockReturnValue(
        queryOf([
          { _id: seen, merchantId: shopA },
          { _id: unseenOlder, merchantId: shopA },
          { _id: unseenB, merchantId: shopB },
        ]),
      );
      viewModel.find.mockReturnValue(queryOf([{ postId: seen }]));

      const result = await service.newPosts(viewerId, [
        String(shopA),
        String(shopB),
      ]);

      expect(result).toEqual({
        [String(shopA)]: String(unseenOlder),
        [String(shopB)]: String(unseenB),
      });
    });

    it("leaves out authors whose recent posts are all seen", async () => {
      const seen = new Types.ObjectId();
      postModel.find.mockReturnValue(
        queryOf([{ _id: seen, merchantId: shopA }]),
      );
      viewModel.find.mockReturnValue(queryOf([{ postId: seen }]));

      expect(await service.newPosts(viewerId, [String(shopA)])).toEqual({});
    });

    it("looks only at published posts from the last 24 hours", async () => {
      postModel.find.mockReturnValue(queryOf([]));
      const before = Date.now();

      await service.newPosts(viewerId, [String(shopA)]);

      const filter = postModel.find.mock.calls[0][0];
      expect(filter.status).toBe("PUBLISHED");
      expect(filter.merchantId).toEqual({ $in: [shopA] });
      const since = filter.publishedAt.$gte.getTime();
      expect(since).toBeGreaterThanOrEqual(before - NEW_POST_WINDOW_MS);
      expect(since).toBeLessThanOrEqual(Date.now() - NEW_POST_WINDOW_MS);
    });

    it("skips bad ids and asks nothing when none are left", async () => {
      expect(await service.newPosts(viewerId, ["nope", ""])).toEqual({});
      expect(postModel.find).not.toHaveBeenCalled();
    });
  });
});
