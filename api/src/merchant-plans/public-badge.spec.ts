import { publicBadge } from "./public-badge";

describe("publicBadge", () => {
  it("shows the plan's badge while the plan is verified", () => {
    expect(
      publicBadge({ planStatus: "verified", verificationLevel: "PROMAX" }),
    ).toBe("PROMAX");
  });

  it("hides the badge while the plan is not verified", () => {
    expect(
      publicBadge({ planStatus: "lapsed", verificationLevel: "PRO" }),
    ).toBeNull();
    expect(publicBadge({ verificationLevel: "PRO" })).toBeNull();
  });

  it("gives no badge to a verified plan without one", () => {
    expect(publicBadge({ planStatus: "verified" })).toBeNull();
    expect(publicBadge(undefined)).toBeNull();
  });
});
