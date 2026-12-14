import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  ChatConversation,
  ChatConversationDocument,
} from "../schemas/chat-conversation.schema";
import {
  ChatMessage,
  ChatMessageDocument,
  type ChatAttachment,
  type ChatLocation,
  type ChatMessageType,
} from "../schemas/chat-message.schema";
import {
  MerchantCustomer,
  MerchantCustomerDocument,
} from "../schemas/merchant-customer.schema";
import { Post, PostDocument } from "../schemas/post.schema";
import { Product, ProductDocument } from "../schemas/product.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { findPublishedPost } from "../posts/published-post";
import { CloudinaryService } from "../users/services/cloudinary.service";
import {
  CHAT_UPLOAD_MAX_BYTES,
  classifyUpload,
  messagePreview,
  responseTimeLabel,
  safeFileName,
} from "./chat-format";
import {
  CUSTOMER_FIELDS,
  SHOP_FIELDS,
  describeCustomer,
  describeShop,
  matchesSearch,
  type ChatCounterpart,
  type CustomerRecord,
  type ShopRecord,
} from "./chat-participants";
import { ChatNotifier } from "./chat-notifier";
import type { ChatSide, SendChatMessageDto } from "./dto/chat.dto";

export const CHAT_PAGE_SIZE = 30;
const CHAT_LIST_LIMIT = 100;
const RESPONSE_SAMPLE_SIZE = 20;
const UPLOAD_FOLDER = "firespot/chats";

type ConversationRecord = ChatConversation & { _id: Types.ObjectId };

interface MessageRecord {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  senderId: Types.ObjectId;
  type: ChatMessageType;
  text: string;
  postId:
    | Types.ObjectId
    | { _id: Types.ObjectId; caption?: string; preview?: { imageUrl?: string } }
    | null;
  productId:
    | Types.ObjectId
    | {
        _id: Types.ObjectId;
        merchantId: Types.ObjectId;
        name: string;
        imageUrl?: string;
      }
    | null;
  attachment: ChatAttachment | null;
  location: ChatLocation | null;
  createdAt?: Date;
}

interface NewMessage {
  type: ChatMessageType;
  text?: string;
  postId?: Types.ObjectId;
  productId?: Types.ObjectId;
  attachment?: ChatAttachment;
  location?: ChatLocation;
}

const POST_FIELDS = "caption preview.imageUrl";
const PRODUCT_FIELDS = "merchantId name imageUrl";

const toObjectId = (id: string, what: string) => {
  if (!Types.ObjectId.isValid(id))
    throw new NotFoundException(`${what} not found`);
  return new Types.ObjectId(id);
};

/** Which side of a chat someone is on, or null when it isn't theirs. */
function sideOf(
  conversation: ConversationRecord,
  userId: string,
): ChatSide | null {
  if (String(conversation.customerId) === userId) return "customer";
  if (String(conversation.merchantId) === userId) return "shop";
  return null;
}

function serializeMessage(message: MessageRecord) {
  // A deleted post populates as null, and the card is simply left off.
  const post =
    message.postId && !(message.postId instanceof Types.ObjectId)
      ? message.postId
      : null;
  const product =
    message.productId && !(message.productId instanceof Types.ObjectId)
      ? message.productId
      : null;
  return {
    _id: String(message._id),
    conversationId: String(message.conversationId),
    senderId: String(message.senderId),
    type: message.type,
    text: message.text,
    post: post
      ? {
          _id: String(post._id),
          caption: post.caption ?? "",
          imageUrl: post.preview?.imageUrl,
        }
      : null,
    product: product
      ? {
          _id: String(product._id),
          merchantId: String(product.merchantId),
          name: product.name,
          imageUrl: product.imageUrl,
        }
      : null,
    attachment: message.attachment
      ? {
          url: message.attachment.url,
          name: message.attachment.name,
          size: message.attachment.size,
          mimeType: message.attachment.mimeType,
        }
      : null,
    location: message.location,
    createdAt: message.createdAt,
  };
}

@Injectable()
export class ChatsService {
  constructor(
    @InjectModel(ChatConversation.name)
    private readonly conversationModel: Model<ChatConversationDocument>,
    @InjectModel(ChatMessage.name)
    private readonly messageModel: Model<ChatMessageDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(MerchantCustomer.name)
    private readonly merchantCustomerModel: Model<MerchantCustomerDocument>,
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    private readonly cloudinaryService: CloudinaryService,
    private readonly notifier: ChatNotifier,
  ) {}

  /** A viewer's chats, newest first: their shops, or their shop's customers. */
  async list(userId: string, side: ChatSide, search = "") {
    const viewerId = toObjectId(userId, "User");
    const filter =
      side === "customer"
        ? { customerId: viewerId, lastMessage: { $ne: null } }
        : {
            merchantId: viewerId,
            lastMessage: { $ne: null },
            merchantArchivedAt: null,
          };
    const conversations = await this.conversationModel
      .find(filter)
      .sort({ "lastMessage.createdAt": -1 })
      .limit(CHAT_LIST_LIMIT)
      .lean<ConversationRecord[]>()
      .exec();
    const counterparts = await this.counterpartsFor(conversations, side);

    return conversations
      .map((conversation) => {
        const counterpart = counterparts.get(String(conversation._id));
        const last = conversation.lastMessage;
        if (!counterpart || !last) return null;
        return {
          _id: String(conversation._id),
          counterpart,
          lastMessage: {
            preview: last.text,
            createdAt: last.createdAt,
            fromMe: String(last.senderId) === userId,
          },
          unread:
            side === "customer"
              ? conversation.customerUnread
              : conversation.merchantUnread,
        };
      })
      .filter(
        (item): item is NonNullable<typeof item> =>
          item !== null && matchesSearch(item.counterpart, search),
      );
  }

  /** The chat between a customer and a shop, started if it doesn't exist. */
  async openWithShop(customerId: string, merchantId: string) {
    const conversation = await this.findOrStart(customerId, merchantId);
    return this.describe(conversation, customerId);
  }

  async get(conversationId: string, userId: string) {
    const conversation = await this.findForViewer(conversationId, userId);
    return this.describe(conversation, userId);
  }

  /** Messages newest first, CHAT_PAGE_SIZE at a time, older than `before`. */
  async messages(conversationId: string, userId: string, before?: string) {
    const conversation = await this.findForViewer(conversationId, userId);
    const query: Record<string, unknown> = { conversationId: conversation._id };
    if (before) query.createdAt = { $lt: new Date(before) };
    const records = await this.messageModel
      .find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(CHAT_PAGE_SIZE + 1)
      .populate("postId", POST_FIELDS)
      .populate("productId", PRODUCT_FIELDS)
      .lean<MessageRecord[]>()
      .exec();
    return {
      data: records.slice(0, CHAT_PAGE_SIZE).map(serializeMessage),
      hasMore: records.length > CHAT_PAGE_SIZE,
    };
  }

  async send(conversationId: string, userId: string, dto: SendChatMessageDto) {
    const conversation = await this.findForViewer(conversationId, userId);
    return this.deliver(conversation, userId, this.fromDto(dto));
  }

  /** A customer messaging a shop, optionally about one of its posts. */
  async sendToShop(
    customerId: string,
    merchantId: string,
    dto: SendChatMessageDto,
  ) {
    const message = this.fromDto(dto);
    if (dto.postId) {
      const post = await findPublishedPost(this.postModel, dto.postId);
      if (String(post.merchantId) !== merchantId) {
        throw new BadRequestException("That post belongs to another shop");
      }
      message.postId = post._id;
    }
    if (dto.productId)
      message.productId = await this.shopItem(merchantId, dto.productId);
    const conversation = await this.findOrStart(customerId, merchantId);
    return this.deliver(conversation, customerId, message);
  }

  /** The shop's own live item a customer is asking about. */
  private async shopItem(merchantId: string, productId: string) {
    const product = await this.productModel
      .findOne({
        _id: toObjectId(productId, "Item"),
        merchantId: toObjectId(merchantId, "Shop"),
        isArchived: { $ne: true },
      })
      .select("_id")
      .lean<{ _id: Types.ObjectId }>()
      .exec();
    if (!product) throw new NotFoundException("Item not found");
    return product._id;
  }

  async upload(
    conversationId: string,
    userId: string,
    file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException("Choose a photo or file to send");
    const kind = classifyUpload(file.mimetype);
    if (!kind) throw new BadRequestException("This type of file can't be sent");
    if (file.size > CHAT_UPLOAD_MAX_BYTES) {
      throw new BadRequestException("Files must be 10 MB or smaller");
    }
    const conversation = await this.findForViewer(conversationId, userId);
    const uploaded =
      kind === "image"
        ? await this.cloudinaryService.uploadDocument(
            file.buffer,
            UPLOAD_FOLDER,
          )
        : await this.cloudinaryService.uploadEvidence(
            file.buffer,
            UPLOAD_FOLDER,
          );
    return this.deliver(conversation, userId, {
      type: kind,
      attachment: {
        url: uploaded.url,
        publicId: uploaded.publicId,
        name: safeFileName(file.originalname),
        size: file.size,
        mimeType: file.mimetype,
      },
    });
  }

  async markRead(conversationId: string, userId: string) {
    const conversation = await this.findForViewer(conversationId, userId);
    const field =
      sideOf(conversation, userId) === "customer"
        ? "customerUnread"
        : "merchantUnread";
    await this.conversationModel.updateOne(
      { _id: conversation._id },
      { $set: { [field]: 0 } },
    );
    this.notifier.emit([userId], "chat.read", {
      conversationId: String(conversation._id),
    });
    return { read: true };
  }

  /** The shop archives the customer record: the chat leaves its list. */
  async archive(conversationId: string, userId: string) {
    const conversation = await this.findForViewer(conversationId, userId);
    if (sideOf(conversation, userId) !== "shop") {
      throw new ForbiddenException("Only the shop can archive this chat");
    }
    await this.conversationModel.updateOne(
      { _id: conversation._id },
      { $set: { merchantArchivedAt: new Date() } },
    );
    this.notifier.emit([userId], "chat.archived", {
      conversationId: String(conversation._id),
    });
    return { archived: true };
  }

  private fromDto(dto: SendChatMessageDto): NewMessage {
    if (dto.type === "location") {
      if (dto.latitude === undefined || dto.longitude === undefined) {
        throw new BadRequestException("A location needs its coordinates");
      }
      return {
        type: "location",
        location: { latitude: dto.latitude, longitude: dto.longitude },
      };
    }
    const text = dto.text?.trim() ?? "";
    if (!text) throw new BadRequestException("Write a message to send");
    return { type: "text", text };
  }

  private async findOrStart(customerId: string, merchantId: string) {
    const customer = toObjectId(customerId, "User");
    const merchant = toObjectId(merchantId, "Shop");
    if (customer.equals(merchant)) {
      throw new BadRequestException("You can't message your own shop");
    }
    const shop = await this.userModel
      .exists({ _id: merchant, role: "merchant" })
      .exec();
    if (!shop) throw new NotFoundException("Shop not found");
    return this.conversationModel
      .findOneAndUpdate(
        { customerId: customer, merchantId: merchant },
        { $setOnInsert: { customerId: customer, merchantId: merchant } },
        { upsert: true, new: true },
      )
      .lean<ConversationRecord>()
      .exec();
  }

  private async findForViewer(conversationId: string, userId: string) {
    const conversation = await this.conversationModel
      .findById(toObjectId(conversationId, "Chat"))
      .lean<ConversationRecord>()
      .exec();
    // Someone else's chat reads as missing, not forbidden.
    if (!conversation || !sideOf(conversation, userId)) {
      throw new NotFoundException("Chat not found");
    }
    return conversation;
  }

  private async describe(conversation: ConversationRecord, userId: string) {
    const side = sideOf(conversation, userId);
    const counterparts = await this.counterpartsFor([conversation], side);
    const counterpart = counterparts.get(String(conversation._id));
    if (!counterpart) throw new NotFoundException("Chat not found");
    return {
      _id: String(conversation._id),
      side,
      counterpart,
      // Customers see how quickly the shop usually replies.
      responseTime:
        side === "customer"
          ? await this.responseTime(conversation.merchantId)
          : null,
    };
  }

  private async responseTime(merchantId: Types.ObjectId) {
    const replies = await this.messageModel
      .find({ senderId: merchantId, responseSeconds: { $gte: 0 } })
      .sort({ createdAt: -1 })
      .limit(RESPONSE_SAMPLE_SIZE)
      .select("responseSeconds")
      .lean<Array<{ responseSeconds: number }>>()
      .exec();
    return responseTimeLabel(replies.map((reply) => reply.responseSeconds));
  }

  /** The other person in each chat, keyed by conversation id. */
  private async counterpartsFor(
    conversations: ConversationRecord[],
    side: ChatSide,
  ): Promise<Map<string, ChatCounterpart>> {
    const result = new Map<string, ChatCounterpart>();
    if (conversations.length === 0) return result;

    if (side === "customer") {
      const shops = await this.userModel
        .find({ _id: { $in: conversations.map((c) => c.merchantId) } })
        .select(SHOP_FIELDS)
        .lean<ShopRecord[]>()
        .exec();
      const byId = new Map(shops.map((shop) => [String(shop._id), shop]));
      for (const conversation of conversations) {
        const shop = byId.get(String(conversation.merchantId));
        if (shop) result.set(String(conversation._id), describeShop(shop));
      }
      return result;
    }

    const customerIds = conversations.map((c) => c.customerId);
    const [customers, saved] = await Promise.all([
      this.userModel
        .find({ _id: { $in: customerIds } })
        .select(CUSTOMER_FIELDS)
        .lean<CustomerRecord[]>()
        .exec(),
      this.merchantCustomerModel
        .find({
          merchantId: conversations[0].merchantId,
          userId: { $in: customerIds },
        })
        .select("_id userId name")
        .lean<
          Array<{ _id: Types.ObjectId; userId: Types.ObjectId; name: string }>
        >()
        .exec(),
    ]);
    const byId = new Map(customers.map((c) => [String(c._id), c]));
    const savedRecords = new Map(saved.map((s) => [String(s.userId), s]));
    for (const conversation of conversations) {
      const id = String(conversation.customerId);
      const customer = byId.get(id);
      if (customer) {
        result.set(
          String(conversation._id),
          describeCustomer(customer, savedRecords.get(id)),
        );
      }
    }
    return result;
  }

  /** Save a message, update the chat, and tell both people. */
  private async deliver(
    conversation: ConversationRecord,
    senderId: string,
    message: NewMessage,
  ) {
    const side = sideOf(conversation, senderId);
    const now = new Date();
    const responseSeconds =
      side === "shop" && conversation.awaitingReplySince
        ? Math.max(
            0,
            Math.round(
              (now.getTime() -
                new Date(conversation.awaitingReplySince).getTime()) /
                1000,
            ),
          )
        : null;

    const created = await this.messageModel.create({
      conversationId: conversation._id,
      senderId: new Types.ObjectId(senderId),
      type: message.type,
      text: message.text ?? "",
      postId: message.postId ?? null,
      productId: message.productId ?? null,
      attachment: message.attachment ?? null,
      location: message.location ?? null,
      responseSeconds,
    });

    const preview = messagePreview({
      type: message.type,
      text: message.text ?? "",
      hasPost: Boolean(message.postId),
      hasProduct: Boolean(message.productId),
    });
    const recipientUnread =
      side === "customer" ? "merchantUnread" : "customerUnread";
    await this.conversationModel.updateOne(
      { _id: conversation._id },
      {
        $set: {
          lastMessage: {
            senderId: created.senderId,
            type: message.type,
            text: preview,
            createdAt: created.createdAt ?? now,
          },
          merchantArchivedAt: null,
          awaitingReplySince:
            side === "shop"
              ? null
              : (conversation.awaitingReplySince ?? created.createdAt ?? now),
        },
        $inc: { [recipientUnread]: 1 },
      },
    );

    const saved = await this.messageModel
      .findById(created._id)
      .populate("postId", POST_FIELDS)
      .populate("productId", PRODUCT_FIELDS)
      .lean<MessageRecord>()
      .exec();
    const serialized = serializeMessage(
      saved ?? (created.toObject() as MessageRecord),
    );
    const recipientId =
      side === "customer" ? conversation.merchantId : conversation.customerId;

    this.notifier.emit(
      [conversation.customerId, conversation.merchantId],
      "chat.message",
      serialized,
    );
    // The recipient sees the sender the way their own chat list shows them.
    const recipientSide: ChatSide = side === "customer" ? "shop" : "customer";
    const names = await this.counterpartsFor([conversation], recipientSide);
    const senderName =
      names.get(String(conversation._id))?.name ?? "New message";
    await this.notifier.push(recipientId, senderName, preview, {
      type: "chat_message",
      conversationId: String(conversation._id),
      side: recipientSide,
      // Tapping the push opens this chat on the recipient's side of the app.
      click_action: `${recipientSide === "shop" ? "/messages" : "/chats"}/view?chatId=${String(conversation._id)}`,
    });
    return serialized;
  }
}
