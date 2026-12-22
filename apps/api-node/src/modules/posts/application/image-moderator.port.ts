import type { ImageUpload } from "../../../shared/domain/upload.js";

export type ImageModerationMode = "analyze" | "publish";

export interface ImageModerator {
  /** Must throw on blocked, uncertain, or unavailable checks. */
  assertAllowed(
    files: ImageUpload[],
    signal?: AbortSignal,
    options?: { mode?: ImageModerationMode }
  ): Promise<void | { sensitiveDocument: boolean }>;
}
