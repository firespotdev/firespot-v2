import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Post, PostDocument } from "../schemas/post.schema";
import {
  PostComment,
  PostCommentDocument,
} from "../schemas/post-comment.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { FirebaseService } from "../services/firebase/firebase.service";
import { findPublishedPost } from "./published-post";

/** The most comments one list returns, newest first. */
export const POST_COMMENTS_LIMIT = 100;
const PUSH_PREVIEW_LENGTH = 80;

interface CommentAuthor {
  _id: Types.ObjectId;
  role?: string;
  fullName?: string;
  businessName?: string;
  profilePhotoUrl?: string;
  businessImageUrl?: string;
  mainAddress?: { city?: string; state?: string };
}

interface CommentRecord {
  _id: Types.ObjectId;
  text: string;
  createdAt?: Date;
  authorId: CommentAuthor | Types.ObjectId | null;
}

const AUTHOR_FIELDS =
  "role fullName businessName profilePhotoUrl businessImageUrl mainAddress";

/** How a commenter is shown: a shop by its business, a customer by name. */
export function describeAuthor(author: CommentAuthor) {
  const isShop = author.role === "merchant";
  const location = isShop
    ? [author.mainAddress?.city, author.mainAddress?.state]
        .filter(Boolean)
        .join(", ")
    : "";
  return {
    _id: String(author._id),
    name:
      (isShop ? author.businessName || author.fullName : author.fullName) ||
      "Firespot user",
    imageUrl:
      (isShop ? author.businessImageUrl : undefined) ||
      author.profilePhotoUrl ||
      undefined,
    location: location || undefined,
  };
}

@Injectable()
export class PostCommentsService {
  private readonly logger = new Logger(PostCommentsService.name);

  constructor(
    @InjectModel(PostComment.name)
    private readonly commentModel: Model<PostCommentDocument>,
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly firebaseService: FirebaseService,
  ) {}

  private serialize(
    comment: CommentRecord,
    viewerId: string,
    postOwnerId: Types.ObjectId,
  ) {
    const author =
      comment.authorId && "role" in comment.authorId ? comment.authorId : null;
    const authorId = author ? String(author._id) : "";
    return {
      _id: String(comment._id),
      text: comment.text,
      createdAt: comment.createdAt,
      author: author ? describeAuthor(author) : null,
      // You can delete your own comment; a post's owner can delete any on it.
      canDelete: authorId === viewerId || String(postOwnerId) === viewerId,
    };
  }

  async list(postId: string, viewerId: string) {
    const post = await findPublishedPost(this.postModel, postId);
    const [comments, total] = await Promise.all([
      this.commentModel
        .find({ postId: post._id })
        .sort({ createdAt: -1 })
        .limit(POST_COMMENTS_LIMIT)
        .populate("authorId", AUTHOR_FIELDS)
        .lean<CommentRecord[]>()
        .exec(),
      this.commentModel.countDocuments({ postId: post._id }),
    ]);
    return {
      data: comments.map((comment) =>
        this.serialize(comment, viewerId, post.merchantId),
      ),
      meta: { total, limit: POST_COMMENTS_LIMIT },
    };
  }

  async create(postId: string, authorId: string, text: string) {
    const post = await findPublishedPost(this.postModel, postId);
    const created = await this.commentModel.create({
      postId: post._id,
      authorId: new Types.ObjectId(authorId),
      text,
    });
    const comment = await this.commentModel
      .findById(created._id)
      .populate("authorId", AUTHOR_FIELDS)
      .lean<CommentRecord>()
      .exec();
    if (!comment) throw new NotFoundException("Comment not found");
    const serialized = this.serialize(comment, authorId, post.merchantId);

    if (String(post.merchantId) !== authorId) {
      await this.notifyOwner(post, serialized.author?.name, text);
    }
    return serialized;
  }

  async remove(postId: string, commentId: string, viewerId: string) {
    const post = await findPublishedPost(this.postModel, postId);
    if (!Types.ObjectId.isValid(commentId)) {
      throw new NotFoundException("Comment not found");
    }
    const comment = await this.commentModel
      .findOne({ _id: new Types.ObjectId(commentId), postId: post._id })
      .select("authorId")
      .lean<{ _id: Types.ObjectId; authorId: Types.ObjectId }>()
      .exec();
    if (!comment) throw new NotFoundException("Comment not found");

    const isAuthor = String(comment.authorId) === viewerId;
    const isOwner = String(post.merchantId) === viewerId;
    if (!isAuthor && !isOwner) {
      throw new ForbiddenException("You can only delete your own comments");
    }
    await this.commentModel.deleteOne({ _id: comment._id });
    return { deleted: true };
  }

  private async notifyOwner(
    post: { _id: Types.ObjectId; merchantId: Types.ObjectId },
    authorName = "Someone",
    text: string,
  ) {
    try {
      const owner = await this.userModel
        .findById(post.merchantId)
        .select("fcmTokens")
        .lean<{ fcmTokens?: string[] }>()
        .exec();
      const preview =
        text.length > PUSH_PREVIEW_LENGTH
          ? `${text.slice(0, PUSH_PREVIEW_LENGTH - 1)}…`
          : text;
      await this.firebaseService.sendPushNotification(
        owner?.fcmTokens ?? [],
        "New comment on your post",
        `${authorName}: ${preview}`,
        { type: "post_comment", postId: String(post._id) },
      );
    } catch (error) {
      // A failed push must never undo the comment itself.
      this.logger.warn(`Comment push failed: ${(error as Error).message}`);
    }
  }
}
