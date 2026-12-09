import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { EventsGateway } from "../events/events/events.gateway";
import { User, UserDocument } from "../schemas/user.schema";
import { FirebaseService } from "../services/firebase/firebase.service";

const PUSH_PREVIEW_LENGTH = 80;

export const userRoom = (userId: Types.ObjectId | string) =>
  `user-${String(userId)}`;

/** Live updates for both people in a chat, and a push for the recipient. */
@Injectable()
export class ChatNotifier {
  private readonly logger = new Logger(ChatNotifier.name);

  constructor(
    private readonly eventsGateway: EventsGateway,
    private readonly firebaseService: FirebaseService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  emit(
    userIds: Array<Types.ObjectId | string>,
    event: string,
    payload: unknown,
  ) {
    const server = this.eventsGateway.server;
    if (!server) return;
    for (const userId of userIds) {
      server.to(userRoom(userId)).emit(event, payload);
    }
  }

  async push(
    recipientId: Types.ObjectId,
    senderName: string,
    preview: string,
    data: Record<string, string>,
  ) {
    try {
      const recipient = await this.userModel
        .findById(recipientId)
        .select("fcmTokens")
        .lean<{ fcmTokens?: string[] }>()
        .exec();
      const body =
        preview.length > PUSH_PREVIEW_LENGTH
          ? `${preview.slice(0, PUSH_PREVIEW_LENGTH - 1)}…`
          : preview;
      await this.firebaseService.sendPushNotification(
        recipient?.fcmTokens ?? [],
        senderName,
        body,
        data,
      );
    } catch (error) {
      // A failed push must never undo the message itself.
      this.logger.warn(`Chat push failed: ${(error as Error).message}`);
    }
  }
}
