import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { Product, ProductSchema } from "../schemas/product.schema";
import { Post, PostSchema } from "../schemas/post.schema";
import { PostComment, PostCommentSchema } from "../schemas/post-comment.schema";
import { PostRepost, PostRepostSchema } from "../schemas/post-repost.schema";
import { User, UserSchema } from "../schemas/user.schema";
import { PostView, PostViewSchema } from "../schemas/post-view.schema";
import { PostViewsService } from "./post-views.service";
import { PostsController, PublicPostsController } from "./posts.controller";
import { PostsService } from "./posts.service";
import { PostEngagementService } from "./post-engagement.service";
import { PostCommentsService } from "./post-comments.service";
import { CloudinaryService } from "../users/services/cloudinary.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Post.name, schema: PostSchema },
      { name: PostRepost.name, schema: PostRepostSchema },
      { name: PostComment.name, schema: PostCommentSchema },
      { name: Product.name, schema: ProductSchema },
      { name: User.name, schema: UserSchema },
      { name: PostView.name, schema: PostViewSchema },
    ]),
  ],
  controllers: [PostsController, PublicPostsController],
  providers: [
    PostsService,
    PostEngagementService,
    PostCommentsService,
    CloudinaryService,
    PostViewsService,
  ],
  exports: [PostsService],
})
export class PostsModule {}
