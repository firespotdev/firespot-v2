import {
  CHAT_UPLOAD_MAX_BYTES,
  classifyUpload,
  messagePreview,
  responseTimeLabel,
  safeFileName,
} from "./chat-format";

describe("messagePreview", () => {
  it("shows text as written", () => {
    expect(messagePreview({ type: "text", text: "Hi there" })).toBe("Hi there");
  });

  it("names what was sent for photos, files and locations", () => {
    expect(messagePreview({ type: "image", text: "" })).toBe("Sent a photo");
    expect(messagePreview({ type: "file", text: "" })).toBe("Sent a file");
    expect(messagePreview({ type: "location", text: "" })).toBe(
      "Shared a location",
    );
  });

  it("says a post was sent when an enquiry has no text", () => {
    expect(messagePreview({ type: "text", text: "", hasPost: true })).toBe(
      "Sent a post",
    );
  });
});

describe("responseTimeLabel", () => {
  it("waits for three replies before saying anything", () => {
    expect(responseTimeLabel([60, 120])).toBeNull();
  });

  it("uses the middle reply time", () => {
    expect(responseTimeLabel([60, 300, 86_400])).toBe(
      "Typically responds in minutes",
    );
    expect(responseTimeLabel([1_800, 2_400, 3_000])).toBe(
      "Typically responds within an hour",
    );
    expect(responseTimeLabel([7_200, 10_800, 20_000])).toBe(
      "Typically responds within a day",
    );
    expect(responseTimeLabel([90_000, 100_000, 200_000])).toBe(
      "Typically responds in a few days",
    );
  });
});

describe("classifyUpload", () => {
  it("accepts photos and common documents", () => {
    expect(classifyUpload("image/jpeg")).toBe("image");
    expect(classifyUpload("image/heic")).toBe("image");
    expect(classifyUpload("application/pdf")).toBe("file");
    expect(
      classifyUpload(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    ).toBe("file");
  });

  it("rejects anything else", () => {
    expect(classifyUpload("application/x-msdownload")).toBeNull();
    expect(classifyUpload("image/svg+xml")).toBeNull();
  });

  it("caps uploads at 10 MB", () => {
    expect(CHAT_UPLOAD_MAX_BYTES).toBe(10 * 1024 * 1024);
  });
});

describe("safeFileName", () => {
  it("keeps the base name and drops paths and control characters", () => {
    expect(safeFileName("../../etc/price\u0000list.pdf")).toBe("pricelist.pdf");
  });

  it("falls back when the name is empty and trims long names", () => {
    expect(safeFileName("")).toBe("file");
    expect(safeFileName(`${"a".repeat(200)}.pdf`)).toHaveLength(120);
  });
});
