import { IsNotEmpty, IsString, MaxLength } from "class-validator";
import { DISPUTE_REPLY_MAX } from "../../reports/order-dispute-rules";

export class DisputeReplyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(DISPUTE_REPLY_MAX)
  note: string;
}
