import type { Request, Response } from "express";
import { HttpError } from "../../../../shared/interfaces/http/http-error.js";
import type { ImageAnalysisUseCases } from "../../application/image-analysis.use-cases.js";
import type { PostUseCases } from "../../application/post.use-cases.js";
import type { IllustrationUseCases } from "../../application/illustration.use-cases.js";
import {
  analyzePostImageSchema,
  createPostSchema,
  dismissMatchSchema,
  idParamSchema,
  listMatchesQuerySchema,
  listOwnPostsQuerySchema,
  listPostsQuerySchema,
  listManagedPostsQuerySchema,
  mediaParamSchema,
  matchFeedbackSchema,
  matchParamSchema,
  updatePostSchema,
  uploadMediaSchema,
  illustrationSchema
} from "./post.validator.js";

export function createPostController({ postService, geminiImageService, illustrations }: {
  postService: PostUseCases;
  geminiImageService: ImageAnalysisUseCases;
  illustrations: IllustrationUseCases;
}) {
  function routeId(request: Request) {
    return idParamSchema.parse(request.params).id;
  }
  function uploadedAnalysisFiles(request: Request) {
    if (request.file) return [request.file];
    if (!request.files) return [];
    if (Array.isArray(request.files)) return request.files;
    return [...(request.files.files ?? []), ...(request.files.file ?? [])];
  }
  const postController = {
    async listManagedPosts(request: Request, response: Response) {
      response.setHeader("Cache-Control", "private, no-store");
      response.json(await postService.listBoard(listManagedPostsQuerySchema.parse(request.query), request.auth));
    },
    async illustrationState(request: Request, response: Response) {
      response.setHeader("Cache-Control", "private, no-store");
      response.json(await illustrations.state(request.auth!.sub));
    },
    async clearIllustrationDraft(request: Request, response: Response) {
      await illustrations.clearDraft(request.auth!.sub);
      response.status(204).send();
    },
    async generateIllustration(request: Request, response: Response) {
      response.setHeader("Cache-Control", "private, no-store");
      const result = await illustrations.generate(request.auth!.sub, illustrationSchema.parse(request.body));
      response.status(result.attempt.status === "PENDING" ? 202 : 200).json(result);
    },
    async illustrationImage(request: Request, response: Response) {
      const image = await illustrations.image(request.auth!.sub, routeId(request));
      response.setHeader("Cache-Control", "private, no-store");
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.type(image.contentType).send(image.body);
    },
    async analyzeImage(request: Request, response: Response) {
      const files = uploadedAnalysisFiles(request);
      if (!files.length) throw new HttpError(400, "Cần gửi ít nhất một ảnh vật phẩm với field name là files.");
      const input = analyzePostImageSchema.parse(request.body);
      const controller = new AbortController();
      const onClose = () => { if (!response.writableEnded) controller.abort(); };
      response.once("close", onClose);
      try {
        const result = await geminiImageService.analyzePostImages(files, input.type, input.provider, controller.signal);
        if (!controller.signal.aborted) response.json(result);
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      } finally {
        response.off("close", onClose);
      }
    },

    async getFormCatalog(_request: Request, response: Response) {
      response.json(await postService.getFormCatalog());
    },

    async listBoard(request: Request, response: Response) {
      response.json(await postService.listBoard(listPostsQuerySchema.parse(request.query), request.auth));
    },

    async listMine(request: Request, response: Response) {
      response.json(await postService.listMine(request.auth!.sub, listOwnPostsQuerySchema.parse(request.query)));
    },

    async getPost(request: Request, response: Response) {
      response.json(await postService.getPost(routeId(request), request.auth));
    },

    async listMatches(request: Request, response: Response) {
      const query = listMatchesQuerySchema.parse(request.query);
      response.json(await postService.listPostMatches(routeId(request), request.auth!, query.page, query.pageSize));
    },

    async recalculateMatches(request: Request, response: Response) {
      const query = listMatchesQuerySchema.parse(request.query);
      response.json(await postService.recalculatePostMatches(routeId(request), request.auth!, query.page, query.pageSize));
    },

    async submitMatchFeedback(request: Request, response: Response) {
      const params = matchParamSchema.parse(request.params);
      response.status(201).json(await postService.submitMatchFeedback(params.id, params.matchId, request.auth!, matchFeedbackSchema.parse(request.body)));
    },

    async dismissMatch(request: Request, response: Response) {
      const params = matchParamSchema.parse(request.params);
      response.status(201).json(await postService.dismissMatch(params.id, params.matchId, request.auth!, dismissMatchSchema.parse(request.body)));
    },

    async createPost(request: Request, response: Response) {
      response.status(201).json(await postService.createPost(request.auth!.sub, createPostSchema.parse(request.body), request.auth!));
    },

    async submitPost(request: Request, response: Response) {
      const files = uploadedAnalysisFiles(request);
      let rawPayload: unknown = request.body;
      if (request.body && typeof request.body.payload === "string") {
        try {
          rawPayload = JSON.parse(request.body.payload);
        } catch {
          throw new HttpError(400, "Dữ liệu bài đăng không hợp lệ.");
        }
      }
      const input = createPostSchema.parse(rawPayload);
      response.status(201).json(await postService.submitPostWithMedia(request.auth!.sub, input, files, request.auth!));
    },

    async updatePost(request: Request, response: Response) {
      response.json(await postService.updatePost(routeId(request), request.auth!.sub, updatePostSchema.parse(request.body), request.auth!));
    },

    async closePost(request: Request, response: Response) {
      response.json(await postService.updatePost(routeId(request), request.auth!.sub, { status: "CLOSED" }, request.auth!));
    },

    async softDeletePost(request: Request, response: Response) {
      await postService.softDeletePost(routeId(request), request.auth!.sub);
      response.status(204).send();
    },

    async uploadMedia(request: Request, response: Response) {
      const file = request.file;
      if (!file) throw new HttpError(400, "Vui lòng gửi tệp ảnh với tên trường là file");
      response.status(201).json(await postService.uploadMedia(
        routeId(request),
        request.auth!.sub,
        uploadMediaSchema.parse(request.body),
        file,
        request.auth!
      ));
    },

    async getMedia(request: Request, response: Response) {
      const params = mediaParamSchema.parse(request.params);
      const media = await postService.getMediaFile(params.postId, params.mediaId, request.auth);
      response.setHeader("Cache-Control", "private, max-age=300");
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.type(media.contentType).send(media.body);
    },

    async deleteMedia(request: Request, response: Response) {
      const params = mediaParamSchema.parse(request.params);
      await postService.deleteMedia(params.postId, params.mediaId, request.auth!.sub);
      response.status(204).send();
    }
  };
  return postController;
}
export type PostController = ReturnType<typeof createPostController>;
