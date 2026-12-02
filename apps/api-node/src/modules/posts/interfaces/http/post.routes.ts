import { Router, type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { mediaPolicy } from "../../../../shared/domain/media.js";
import type { AuthMiddleware } from "../../../../shared/interfaces/http/auth.middleware.js";
import { HttpError } from "../../../../shared/interfaces/http/http-error.js";
import type { PostController } from "./post.controller.js";

export function createPostRoutes({ postController, auth }: {
  postController: PostController;
  auth: AuthMiddleware;
}) {
  const { optionalAuth, requireAuth } = auth;
  const postRoutes = Router();
  const imageFileFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
    if (!mediaPolicy.allowedMimeTypes.includes(file.mimetype as any)) {
      return cb(new HttpError(400, "Định dạng tệp ảnh không được hỗ trợ. Chỉ chấp nhận JPEG, PNG hoặc WEBP."));
    }
    cb(null, true);
  };
  const mediaUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: mediaPolicy.maxBytes, files: 1, fields: 10, fieldSize: 1024 * 1024, parts: 20 },
    fileFilter: imageFileFilter
  });
  const analysisUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: mediaPolicy.maxBytes, files: 5, fields: 10, fieldSize: 1024 * 1024, parts: 20 },
    fileFilter: imageFileFilter
  });
  const imageAnalysisLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Bạn đã phân tích quá nhiều ảnh. Vui lòng thử lại sau." }
  });
  const matchingRecalculationLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Bạn đã yêu cầu tính lại matching quá nhiều lần. Vui lòng thử lại sau." }
  });
  const postCreateLimit = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { message: "Bạn đã tạo quá nhiều bài đăng. Vui lòng thử lại sau." } });
  const illustrationLimit = rateLimit({ windowMs: 15 * 60_000, limit: 12, standardHeaders: true, legacyHeaders: false,
    message: { message: "Bạn đã yêu cầu tạo ảnh quá nhiều lần. Vui lòng thử lại sau." } });
  function uploadSingleImage(request: Request, response: Response, next: NextFunction) {
    mediaUpload.single("file")(request, response, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        return next(new HttpError(status, error.code === "LIMIT_FILE_SIZE" ? "Ảnh vượt quá giới hạn 10 MB." : "Tệp ảnh tải lên không hợp lệ."));
      }
      next(error);
    });
  }
  function uploadAnalysisImages(request: Request, response: Response, next: NextFunction) {
    analysisUpload.fields([
      { name: "files", maxCount: 5 },
      { name: "file", maxCount: 1 }
    ])(request, response, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        const message = error.code === "LIMIT_FILE_SIZE"
          ? "Mỗi ảnh phân tích không được vượt quá 10 MB."
          : error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE"
            ? "Chỉ được phân tích tối đa 5 ảnh trong một lần."
            : "Danh sách ảnh phân tích không hợp lệ.";
        return next(new HttpError(status, message));
      }
      next(error);
    });
  }
  postRoutes.get("/", optionalAuth, (req, res, next) => postController.listBoard(req, res).catch(next));
  postRoutes.get("/management", requireAuth, auth.requireAnyRole("ADMIN", "STAFF"), (req, res, next) => postController.listManagedPosts(req, res).catch(next));
  postRoutes.get("/catalog", optionalAuth, (req, res, next) => postController.getFormCatalog(req, res).catch(next));
  postRoutes.get("/mine", requireAuth, (req, res, next) => postController.listMine(req, res).catch(next));
  postRoutes.get("/illustrations/draft", requireAuth, (req, res, next) => postController.illustrationState(req, res).catch(next));
  postRoutes.delete("/illustrations/draft", requireAuth, (req, res, next) => postController.clearIllustrationDraft(req, res).catch(next));
  postRoutes.post("/illustrations", requireAuth, illustrationLimit, (req, res, next) => postController.generateIllustration(req, res).catch(next));
  postRoutes.get("/illustrations/:id/image", requireAuth, (req, res, next) => postController.illustrationImage(req, res).catch(next));
  postRoutes.post("/analyze-image", requireAuth, imageAnalysisLimit, uploadAnalysisImages, (req, res, next) => postController.analyzeImage(req, res).catch(next));
  postRoutes.post("/submit", requireAuth, postCreateLimit, uploadAnalysisImages, (req, res, next) => postController.submitPost(req, res).catch(next));
  postRoutes.post("/", requireAuth, postCreateLimit, (req, res, next) => postController.createPost(req, res).catch(next));
  postRoutes.get("/:id/matches", requireAuth, (req, res, next) => postController.listMatches(req, res).catch(next));
  postRoutes.post("/:id/matches/recalculate", requireAuth, matchingRecalculationLimit, (req, res, next) => postController.recalculateMatches(req, res).catch(next));
  postRoutes.post("/:id/matches/:matchId/feedback", requireAuth, matchingRecalculationLimit, (req, res, next) => postController.submitMatchFeedback(req, res).catch(next));
  postRoutes.post("/:id/matches/:matchId/dismiss", requireAuth, matchingRecalculationLimit, (req, res, next) => postController.dismissMatch(req, res).catch(next));
  postRoutes.get("/:id", optionalAuth, (req, res, next) => postController.getPost(req, res).catch(next));
  postRoutes.patch("/:id", requireAuth, (req, res, next) => postController.updatePost(req, res).catch(next));
  postRoutes.post("/:id/close", requireAuth, (req, res, next) => postController.closePost(req, res).catch(next));
  postRoutes.delete("/:id", requireAuth, (req, res, next) => postController.softDeletePost(req, res).catch(next));
  postRoutes.post("/:id/media", requireAuth, uploadSingleImage, (req, res, next) => postController.uploadMedia(req, res).catch(next));
  postRoutes.get("/:postId/media/:mediaId", optionalAuth, (req, res, next) => postController.getMedia(req, res).catch(next));
  postRoutes.delete("/:postId/media/:mediaId", requireAuth, (req, res, next) => postController.deleteMedia(req, res).catch(next));
  return postRoutes;
}
