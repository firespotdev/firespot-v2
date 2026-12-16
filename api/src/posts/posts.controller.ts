import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post as HttpPost,
  Query,
  Request as NestRequest,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import {
  CreatePostDto,
  PostFeedQueryDto,
  PreviewPostDto,
  UpdatePostDto,
} from "./dto/post.dto";
import { PostsService } from "./posts.service";
import { PostEngagementService } from "./post-engagement.service";
import { PostCommentsService } from "./post-comments.service";
import { CreatePostCommentDto } from "./dto/post-comment.dto";
import { NewPostsQueryDto } from "./dto/post-view.dto";
import { PostViewsService } from "./post-views.service";

type AuthenticatedRequest = Request & { user: { userId: string } };

@ApiTags("posts")
@Controller("posts")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("JWT-auth")
export class PostsController {
  constructor(
    private readonly postsService: PostsService,
    private readonly engagementService: PostEngagementService,
    private readonly commentsService: PostCommentsService,
    private readonly viewsService: PostViewsService,
  ) {}

  @HttpPost("preview")
  preview(
    @NestRequest() req: AuthenticatedRequest,
    @Body() dto: PreviewPostDto,
  ) {
    return this.postsService.preview(req.user.userId, dto.sourceUrl);
  }

  @HttpPost()
  create(@NestRequest() req: AuthenticatedRequest, @Body() dto: CreatePostDto) {
    return this.postsService.create(req.user.userId, dto);
  }

  @Get()
  listMine(@NestRequest() req: AuthenticatedRequest) {
    return this.postsService.listMine(req.user.userId);
  }

  /** Posts from the shops the customer saved, newest first. */
  @Get("following")
  following(@NestRequest() req: AuthenticatedRequest) {
    return this.postsService.followingFeed(req.user.userId);
  }

  /** Each author's newest post from the last day you haven't opened. */
  @Get("new")
  newPosts(
    @NestRequest() req: AuthenticatedRequest,
    @Query() query: NewPostsQueryDto,
  ) {
    return this.viewsService.newPosts(req.user.userId, query.authors ?? []);
  }

  /** You opened this post, so it no longer lights its author's ring. */
  @HttpPost(":id/view")
  markViewed(
    @NestRequest() req: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.viewsService.markViewed(id, req.user.userId);
  }

  /** Save, repost and comment counts, and whether you reposted it. */
  @Get(":id/engagement")
  engagement(
    @NestRequest() req: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.engagementService.engagement(id, req.user.userId);
  }

  @HttpPost(":id/repost")
  repost(@NestRequest() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.engagementService.repost(id, req.user.userId);
  }

  @Delete(":id/repost")
  undoRepost(
    @NestRequest() req: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.engagementService.undoRepost(id, req.user.userId);
  }

  @Get(":id/comments")
  comments(@NestRequest() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.commentsService.list(id, req.user.userId);
  }

  @HttpPost(":id/comments")
  addComment(
    @NestRequest() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() dto: CreatePostCommentDto,
  ) {
    return this.commentsService.create(id, req.user.userId, dto.text);
  }

  @Delete(":id/comments/:commentId")
  deleteComment(
    @NestRequest() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("commentId") commentId: string,
  ) {
    return this.commentsService.remove(id, commentId, req.user.userId);
  }

  @Get(":id")
  getMine(@NestRequest() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.postsService.getMine(id, req.user.userId);
  }

  @Patch(":id")
  update(
    @NestRequest() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() dto: UpdatePostDto,
  ) {
    return this.postsService.update(id, req.user.userId, dto);
  }

  @Delete(":id")
  remove(@NestRequest() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.postsService.remove(id, req.user.userId);
  }
}

@ApiTags("posts")
@Controller("public/posts")
export class PublicPostsController {
  constructor(private readonly postsService: PostsService) {}

  @Get("feed")
  feed(@Query() query: PostFeedQueryDto) {
    return this.postsService.feed(query);
  }

  @Get("merchant/:merchantId")
  listByMerchant(@Param("merchantId") merchantId: string) {
    return this.postsService.listPublicByMerchant(merchantId);
  }

  // Declared after "feed" and "merchant/:merchantId" so it doesn't catch them.
  @Get(":postId")
  findOne(@Param("postId") postId: string) {
    return this.postsService.findPublicById(postId);
  }
}
