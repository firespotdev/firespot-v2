import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../schemas/user.schema";
import { UpdateOrderSettingsDto } from "./dto/order-settings.dto";
import { OrderSettings, withDefaults } from "./order-settings";

/** Reads and saves how a shop takes remote orders. */
@Injectable()
export class OrderSettingsService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  async get(merchantId: string): Promise<OrderSettings> {
    return withDefaults(await this.savedFor(merchantId));
  }

  async update(
    merchantId: string,
    dto: UpdateOrderSettingsDto,
  ): Promise<OrderSettings> {
    const current = withDefaults(await this.savedFor(merchantId));
    const ids = dto.deliveryAreas?.map((area) => area.id) ?? [];
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException("Each delivery area must be different");
    }
    // Validated DTOs carry every field, unset ones as undefined; only the
    // fields the shop actually sent may change.
    const sent = Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    ) as UpdateOrderSettingsDto;
    const next: OrderSettings = {
      ...current,
      ...sent,
      deliveryAreas: dto.deliveryAreas
        ? dto.deliveryAreas.map(({ id, name, fee }) => ({
            id,
            name: name.trim(),
            fee,
          }))
        : current.deliveryAreas,
    };
    await this.userModel.updateOne(
      { _id: new Types.ObjectId(merchantId) },
      { $set: { orderSettings: next } },
    );
    return next;
  }

  private async savedFor(
    merchantId: string,
  ): Promise<Partial<OrderSettings> | undefined> {
    const user = await this.userModel
      .findById(merchantId)
      .select("role orderSettings")
      .lean<{ role?: string; orderSettings?: Partial<OrderSettings> }>();
    if (user?.role !== "merchant") {
      throw new ForbiddenException("Only shops have order settings");
    }
    return user.orderSettings;
  }
}
