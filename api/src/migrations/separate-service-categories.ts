/**
 * Gives every product category a kind, so services and items keep separate
 * categories. Dry run by default; pass --apply to write.
 *
 * 1. Drops the old unique index on (merchantId, name).
 * 2. Marks categories without a kind as ITEM.
 * 3. Moves services into a SERVICE category of the same name: a category
 *    holding only services becomes one; a mixed one gets a service twin.
 * 4. Builds the new unique index on (merchantId, kind, name).
 */
import * as fs from "fs";
import * as path from "path";
import mongoose, { Types } from "mongoose";

const OLD_INDEX = "merchantId_1_name_1";

function mongoUri() {
  const envPath = path.resolve(__dirname, "../../.env");
  const env = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
  const uri =
    process.env.MONGODB_URI ||
    env
      .match(/^\s*MONGODB_URI\s*=\s*(.+)\s*$/m)?.[1]
      .trim()
      .replace(/^["']|["']$/g, "");
  if (!uri) throw new Error("MONGODB_URI is required");
  return uri;
}

interface CategoryRow {
  _id: Types.ObjectId;
  merchantId: Types.ObjectId;
  name: string;
  sortOrder?: number;
  kind?: string;
}

async function main() {
  const apply = process.argv.includes("--apply");
  await mongoose.connect(mongoUri(), { autoIndex: false, autoCreate: false });
  const categories =
    mongoose.connection.collection<CategoryRow>("productcategories");
  const products = mongoose.connection.collection("products");

  const indexes = await categories.indexes();
  const hasOldIndex = indexes.some((index) => index.name === OLD_INDEX);
  console.log(`Old name-only index present: ${hasOldIndex}`);
  if (apply && hasOldIndex) await categories.dropIndex(OLD_INDEX);

  const unmarked = await categories.countDocuments({
    kind: { $exists: false },
  });
  console.log(`Categories to mark as ITEM: ${unmarked}`);
  if (apply) {
    await categories.updateMany(
      { kind: { $exists: false } },
      { $set: { kind: "ITEM" } },
    );
  }

  const serviceCategoryIds: Types.ObjectId[] = await products.distinct(
    "categoryId",
    { kind: "SERVICE" },
  );
  for (const categoryId of serviceCategoryIds) {
    const category = await categories.findOne({ _id: categoryId });
    if (!category || category.kind === "SERVICE") continue;
    const itemCount = await products.countDocuments({
      categoryId,
      kind: { $ne: "SERVICE" },
    });
    if (itemCount === 0) {
      console.log(`Mark "${category.name}" as a service category`);
      if (apply) {
        await categories.updateOne(
          { _id: categoryId },
          { $set: { kind: "SERVICE" } },
        );
      }
      continue;
    }
    console.log(
      `Move services out of "${category.name}" (${itemCount} items stay)`,
    );
    if (!apply) continue;
    const twin = await categories.findOneAndUpdate(
      { merchantId: category.merchantId, kind: "SERVICE", name: category.name },
      {
        $setOnInsert: {
          merchantId: category.merchantId,
          name: category.name,
          kind: "SERVICE",
          sortOrder: category.sortOrder ?? 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    await products.updateMany(
      { categoryId, kind: "SERVICE" },
      { $set: { categoryId: twin!._id } },
    );
  }

  if (apply) {
    await categories.createIndex(
      { merchantId: 1, kind: 1, name: 1 },
      { unique: true },
    );
  }
  console.log(apply ? "Done." : "Dry run. Pass --apply to write.");
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Migration failed:", error);
  await mongoose.disconnect();
  process.exit(1);
});
