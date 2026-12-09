import { Types } from "mongoose";

/** When a post was last reposted. */
export interface RepostTime {
  postId: Types.ObjectId;
  lastRepostAt: Date;
}

interface FeedPost {
  _id: Types.ObjectId | string;
  publishedAt?: Date | string;
  createdAt?: Date | string;
}

const timeOf = (value?: Date | string) =>
  value ? new Date(value).getTime() : 0;

/**
 * Orders the Latest feed by each post's newest activity: its publishing or
 * its newest repost, whichever is later. Each post appears once.
 */
export function orderFeedByReposts<T extends FeedPost>(
  posts: T[],
  reposts: RepostTime[],
  limit: number,
): T[] {
  const repostedAt = new Map(
    reposts.map((item) => [String(item.postId), timeOf(item.lastRepostAt)]),
  );
  const seen = new Set<string>();

  return posts
    .filter((post) => {
      const id = String(post._id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((post) => ({
      post,
      at: Math.max(
        timeOf(post.publishedAt || post.createdAt),
        repostedAt.get(String(post._id)) ?? 0,
      ),
    }))
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
    .map(({ post }) => post);
}
