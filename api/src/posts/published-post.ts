import { NotFoundException } from "@nestjs/common";
import { Model, Types } from "mongoose";
import { PostDocument } from "../schemas/post.schema";

/** A published post's id and owner, or Not found for drafts and bad ids. */
export async function findPublishedPost(
  postModel: Model<PostDocument>,
  postId: string,
): Promise<{ _id: Types.ObjectId; merchantId: Types.ObjectId }> {
  if (!Types.ObjectId.isValid(postId)) {
    throw new NotFoundException("Post not found");
  }
  const post = await postModel
    .findOne({ _id: new Types.ObjectId(postId), status: "PUBLISHED" })
    .select("_id merchantId")
    .lean<{ _id: Types.ObjectId; merchantId: Types.ObjectId }>()
    .exec();
  if (!post) throw new NotFoundException("Post not found");
  return post;
}
