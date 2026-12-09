import { Types } from "mongoose";
import { orderFeedByReposts } from "./post-repost-feed";

const post = (publishedAt: string) => ({
  _id: new Types.ObjectId(),
  publishedAt: new Date(publishedAt),
});

describe("orderFeedByReposts", () => {
  it("keeps publish order when nothing was reposted", () => {
    const a = post("2026-12-05");
    const b = post("2026-12-01");
    expect(orderFeedByReposts([b, a], [], 10)).toEqual([a, b]);
  });

  it("moves a post to its newest repost time", () => {
    const newer = post("2026-12-05");
    const older = post("2026-12-01");
    const ordered = orderFeedByReposts(
      [newer, older],
      [{ postId: older._id, lastRepostAt: new Date("2026-12-08") }],
      10,
    );
    expect(ordered).toEqual([older, newer]);
  });

  it("never moves a post below its publish time", () => {
    const a = post("2026-12-05");
    const b = post("2026-12-03");
    const ordered = orderFeedByReposts(
      [a, b],
      [{ postId: a._id, lastRepostAt: new Date("2026-12-01") }],
      10,
    );
    expect(ordered).toEqual([a, b]);
  });

  it("shows each post once and stops at the limit", () => {
    const a = post("2026-12-05");
    const b = post("2026-12-04");
    const c = post("2026-12-03");
    expect(orderFeedByReposts([a, a, b, c], [], 2)).toEqual([a, b]);
  });
});
