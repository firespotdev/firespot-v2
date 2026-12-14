import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { EventsModule } from "../events/events.module";
import {
  ChatConversation,
  ChatConversationSchema,
} from "../schemas/chat-conversation.schema";
import { ChatMessage, ChatMessageSchema } from "../schemas/chat-message.schema";
import {
  MerchantCustomer,
  MerchantCustomerSchema,
} from "../schemas/merchant-customer.schema";
import { Post, PostSchema } from "../schemas/post.schema";
import { Product, ProductSchema } from "../schemas/product.schema";
import { User, UserSchema } from "../schemas/user.schema";
import { CloudinaryService } from "../users/services/cloudinary.service";
import { ChatNotifier } from "./chat-notifier";
import { ChatsController } from "./chats.controller";
import { ChatsService } from "./chats.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ChatConversation.name, schema: ChatConversationSchema },
      { name: ChatMessage.name, schema: ChatMessageSchema },
      { name: MerchantCustomer.name, schema: MerchantCustomerSchema },
      { name: Post.name, schema: PostSchema },
      { name: Product.name, schema: ProductSchema },
      { name: User.name, schema: UserSchema },
    ]),
    EventsModule,
  ],
  controllers: [ChatsController],
  providers: [ChatsService, ChatNotifier, CloudinaryService],
})
export class ChatsModule {}
