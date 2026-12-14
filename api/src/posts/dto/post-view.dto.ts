import { Transform } from "class-transformer";
import { ArrayMaxSize, IsArray, IsMongoId, IsOptional } from "class-validator";
import { MAX_AUTHORS } from "../post-views.service";

/** `?authors=id1,id2`: whose avatars are on screen. */
export class NewPostsQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string"
      ? value
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean)
      : value,
  )
  @IsArray()
  @ArrayMaxSize(MAX_AUTHORS)
  @IsMongoId({ each: true })
  authors?: string[];
}
