import { CustomerCartDraftSchema } from "./customer-cart-draft.schema";

describe("CustomerCartDraftSchema indexes", () => {
  const expiresAtIndexes = () =>
    CustomerCartDraftSchema.indexes().filter(
      ([fields]) => "expiresAt" in fields,
    );

  it("declares expiresAt only once, so the TTL index is the one that gets built", () => {
    const { index: pathIndex } = CustomerCartDraftSchema.path("expiresAt")
      .options as { index?: unknown };
    expect(pathIndex).toBeFalsy();
    expect(expiresAtIndexes()).toHaveLength(1);
  });

  it("expires drafts at their expiresAt time", () => {
    const [[fields, options]] = expiresAtIndexes();
    expect(fields).toEqual({ expiresAt: 1 });
    expect(options).toMatchObject({ expireAfterSeconds: 0 });
  });
});
