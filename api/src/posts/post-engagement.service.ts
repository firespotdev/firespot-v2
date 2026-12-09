import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Post, PostDocument } from "../schemas/post.schema";
import {
  PostComment,
  PostCommentDocument,
} from "../schemas/post-comment.schema";
import { PostRepost, PostRepostDocument } from "../schemas/post-repost.schema";
import { User, UserDocument } from "../schemas/user.schema";
import type { RepostTime } from "./post-repost-feed";
import { findPublishedPost } from "./published-post";

export interface PostEngagement {
  saveCount: number;
  repostCount: number;
  commentCount: number;
  reposted: boolean;
}

/** Reposts, and the save, repost and comment counts a post shows. */
@Injectable()
export class PostEngagementService {
  constructor(
    @InjectModel(PostRepost.name)
    private readonly repostModel: Model<PostRepostDocument>,
    @InjectModel(PostComment.name)
    private readonly commentModel: Model<PostCommentDocument>,
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  private async countsFor(
    postId: Types.ObjectId,
    userId: string,
  ): Promise<PostEngagement> {
    const [saveCount, repostCount, commentCount, mine] = await Promise.all([
      this.userModel.countDocuments({ savedPosts: postId }),
      this.repostModel.countDocuments({ postId }),
      this.commentModel.countDocuments({ postId }),
      this.repostModel.exists({
        postId,
        userId: new Types.ObjectId(userId),
      }),
    ]);
    return { saveCount, repostCount, commentCount, reposted: Boolean(mine) };
  }

  async engagement(postId: string, userId: string) {
    const post = await findPublishedPost(this.postModel, postId);
    return this.countsFor(post._id, userId);
  }

  /** Reposting twice keeps one repost. */
  async repost(postId: string, userId: string) {
    const post = await findPublishedPost(this.postModel, postId);
    const userObjectId = new Types.ObjectId(userId);
    await this.repostModel.updateOne(
      { postId: post._id, userId: userObjectId },
      { $setOnInsert: { postId: post._id, userId: userObjectId } },
      { upsert: true },
    );
    return this.countsFor(post._id, userId);
  }

  async undoRepost(postId: string, userId: string) {
    const post = await findPublishedPost(this.postModel, postId);
    await this.repostModel.deleteOne({
      postId: post._id,
      userId: new Types.ObjectId(userId),
    });
    return this.countsFor(post._id, userId);
  }

  /** The most recently reposted posts, newest repost first. */
  async recentRepostTimes(limit: number): Promise<RepostTime[]> {
    return this.repostModel.aggregate<RepostTime>([
      { $sort: { createdAt: -1 } },
      { $group: { _id: "$postId", lastRepostAt: { $first: "$createdAt" } } },
      { $sort: { lastRepostAt: -1 } },
      { $limit: limit },
      { $project: { _id: 0, postId: "$_id", lastRepostAt: 1 } },
    ]);
  }

  /** A deleted post takes its reposts and comments with it. */
  async removeForPost(postId: Types.ObjectId) {
    await Promise.all([
      this.repostModel.deleteMany({ postId }),
      this.commentModel.deleteMany({ postId }),
    ]);
  }
}
