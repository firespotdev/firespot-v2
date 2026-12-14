import type { ChatMessageType } from "../schemas/chat-message.schema";

export const CHAT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const RESPONSE_SAMPLE_MIN = 3;
const FILE_NAME_MAX = 120;

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

const FILE_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
]);

/** What the chat list shows for a message. */
export function messagePreview(message: {
  type: ChatMessageType;
  text: string;
  hasPost?: boolean;
  hasProduct?: boolean;
}): string {
  switch (message.type) {
    case "image":
      return "Sent a photo";
    case "file":
      return "Sent a file";
    case "location":
      return "Shared a location";
    default:
      if (message.text) return message.text;
      if (message.hasPost) return "Sent a post";
      return message.hasProduct ? "Sent an item" : "";
  }
}

/** "Typically responds in minutes" and so on, from a shop's reply times. */
export function responseTimeLabel(seconds: number[]): string | null {
  if (seconds.length < RESPONSE_SAMPLE_MIN) return null;
  const sorted = [...seconds].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (median < 15 * MINUTE) return "Typically responds in minutes";
  if (median < HOUR) return "Typically responds within an hour";
  if (median < DAY) return "Typically responds within a day";
  return "Typically responds in a few days";
}

/** Whether an upload is sent as a photo or a file, or not allowed. */
export function classifyUpload(mimeType: string): "image" | "file" | null {
  if (IMAGE_TYPES.has(mimeType)) return "image";
  if (FILE_TYPES.has(mimeType)) return "file";
  return null;
}

/** A file's name as shown in the chat: no folders, no control characters. */
export function safeFileName(original: string): string {
  const base = original.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!clean) return "file";
  if (clean.length <= FILE_NAME_MAX) return clean;
  const dot = clean.lastIndexOf(".");
  const extension = dot > 0 ? clean.slice(dot) : "";
  return clean.slice(0, FILE_NAME_MAX - extension.length) + extension;
}
