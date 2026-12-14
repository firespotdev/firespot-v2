import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Post, PostDocument } from "../schemas/post.schema";
import { PostView, PostViewDocument } from "../schemas/post-view.schema";
import { findPublishedPost } from "./published-post";

/** How long a post can light its author's ring. */
export const NEW_POST_WINDOW_MS = 24 * 60 * 60 * 1000;
/** The most authors one lookup takes. */
export const MAX_AUTHORS = 100;

interface RecentPost {
  _id: Types.ObjectId;
  merchantId: Types.ObjectId;
}

/** Which posts someone has opened, and whose recent posts they haven't. */
@Injectable()
export class PostViewsService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(PostView.name)
    private readonly viewModel: Model<PostViewDocument>,
  ) {}

  /** Opening a post twice keeps one view. */
  async markViewed(postId: string, userId: string) {
    const post = await findPublishedPost(this.postModel, postId);
    const userObjectId = new Types.ObjectId(userId);
    await this.viewModel.updateOne(
      { postId: post._id, userId: userObjectId },
      { $setOnInsert: { postId: post._id, userId: userObjectId } },
      { upsert: true },
    );
    return { viewed: true };
  }

  /**
   * Each author's newest post from the last 24 hours that the viewer has not
   * opened, keyed by author id. Authors with nothing new are left out.
   */
  async newPosts(
    viewerId: string,
    authorIds: string[],
  ): Promise<Record<string, string>> {
    const authors = [...new Set(authorIds)]
      .filter((id) => Types.ObjectId.isValid(id))
      .slice(0, MAX_AUTHORS)
      .map((id) => new Types.ObjectId(id));
    if (authors.length === 0) return {};

    const recent = await this.postModel
      .find({
        merchantId: { $in: authors },
        status: "PUBLISHED",
        publishedAt: { $gte: new Date(Date.now() - NEW_POST_WINDOW_MS) },
      })
      .sort({ publishedAt: -1 })
      .select("_id merchantId")
      .lean<RecentPost[]>()
      .exec();
    if (recent.length === 0) return {};

    const seen = await this.seenIds(
      viewerId,
      recent.map((post) => post._id),
    );
    return recent.reduce<Record<string, string>>((found, post) => {
      const author = String(post.merchantId);
      if (found[author] || seen.has(String(post._id))) return found;
      return { ...found, [author]: String(post._id) };
    }, {});
  }

  private async seenIds(viewerId: string, postIds: Types.ObjectId[]) {
    const views = await this.viewModel
      .find({
        userId: new Types.ObjectId(viewerId),
        postId: { $in: postIds },
      })
      .select("postId")
      .lean<Array<{ postId: Types.ObjectId }>>()
      .exec();
    return new Set(views.map((view) => String(view.postId)));
  }
}
