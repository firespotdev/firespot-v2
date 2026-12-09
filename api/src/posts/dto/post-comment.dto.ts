import { Transform } from "class-transformer";
import { IsNotEmpty, IsString, MaxLength } from "class-validator";
import { POST_COMMENT_MAX } from "../../schemas/post-comment.schema";

export class CreatePostCommentDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(POST_COMMENT_MAX)
  text: string;
}
