import { Model, Types } from "mongoose";
import { ProductDocument } from "../schemas/product.schema";

export interface StockLine {
  productId: Types.ObjectId | string;
  quantity: number;
}

/** Quantities per product: two variants of one product share its stock. */
export function stockNeeds(lines: StockLine[]): Map<string, number> {
  const needs = new Map<string, number>();
  for (const line of lines) {
    const id = String(line.productId);
    needs.set(id, (needs.get(id) ?? 0) + line.quantity);
  }
  return needs;
}

async function adjust(
  productModel: Model<ProductDocument>,
  productId: string,
  spotId: Types.ObjectId,
  delta: number,
): Promise<boolean> {
  const filter: Record<string, unknown> = {
    _id: new Types.ObjectId(productId),
  };
  // Taking stock needs enough left at that location; giving back doesn't.
  filter.stock =
    delta < 0
      ? { $elemMatch: { spotId, quantity: { $gte: -delta } } }
      : { $elemMatch: { spotId } };
  const result = await productModel.updateOne(filter, {
    $inc: { "stock.$.quantity": delta },
  });
  return result.modifiedCount === 1;
}

/**
 * Holds the order's items at its location. All or nothing: if any item is
 * short, what was already taken is put back and this returns false.
 */
export async function reserveStock(
  productModel: Model<ProductDocument>,
  spotId: Types.ObjectId,
  lines: StockLine[],
): Promise<boolean> {
  const taken: Array<[string, number]> = [];
  for (const [productId, quantity] of stockNeeds(lines)) {
    if (!(await adjust(productModel, productId, spotId, -quantity))) {
      for (const [id, qty] of taken) {
        await adjust(productModel, id, spotId, qty);
      }
      return false;
    }
    taken.push([productId, quantity]);
  }
  return true;
}

/** Puts held items back at the location, for a cancelled order. */
export async function releaseStock(
  productModel: Model<ProductDocument>,
  spotId: Types.ObjectId,
  lines: StockLine[],
): Promise<void> {
  for (const [productId, quantity] of stockNeeds(lines)) {
    await adjust(productModel, productId, spotId, quantity);
  }
}
