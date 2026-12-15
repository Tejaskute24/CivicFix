// src/features/ai/ai.controller.ts
import { Request, Response, NextFunction } from 'express';
import { AIService } from './ai.service';
import { sendSuccess, sendError } from '../../core/utils/response';
import { getGeminiClient, isAllowedCloudinaryImageUrl } from '../../core/external/gemini';
import { env } from '../../core/config/env';
import { prisma } from '../../core/database/prisma';

export class AIController {
  public static async compareImages(req: Request, res: Response, next: NextFunction) {
    try {
      // Accept both test-prompt field names and legacy field names
      const beforePhotoUrl = req.body.imageUrl1 || req.body.beforePhotoUrl;
      const afterPhotoUrl = req.body.imageUrl2 || req.body.afterPhotoUrl;

      if (!beforePhotoUrl || !afterPhotoUrl) {
        sendError(
          res,
          'Both image URLs are required. Use imageUrl1/imageUrl2 or beforePhotoUrl/afterPhotoUrl.',
          400,
          'MISSING_IMAGES'
        );
        return;
      }

      if (!isAllowedCloudinaryImageUrl(beforePhotoUrl) || !isAllowedCloudinaryImageUrl(afterPhotoUrl)) {
        sendError(
          res,
          'Image URLs must be HTTPS res.cloudinary.com URLs under the configured cloud name.',
          400,
          'INVALID_IMAGE_URL'
        );
        return;
      }

      const [u1, u2] = await Promise.all([
        prisma.upload.findUnique({ where: { url: beforePhotoUrl }, select: { id: true } }),
        prisma.upload.findUnique({ where: { url: afterPhotoUrl }, select: { id: true } }),
      ]);
      if (!u1 || !u2) {
        sendError(res, 'Image URLs must reference uploaded files.', 400, 'UNKNOWN_UPLOAD');
        return;
      }

      const result = await AIService.compareImages(beforePhotoUrl, afterPhotoUrl);
      sendSuccess(res, { ...result, similarityScore: result.similarity }, 'Image comparison evaluation completed.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Comparison evaluation failed';
      sendError(res, msg, 500, 'AI_EVALUATION_FAILED');
    }
  }

  public static async classifyImage(req: Request, res: Response, next: NextFunction) {
    try {
      // Accept both test-prompt field name (imageUrl) and legacy (photoUrl)
      const photoUrl = req.body.imageUrl || req.body.photoUrl;

      if (!photoUrl) {
        sendError(res, 'imageUrl is required for classification.', 400, 'MISSING_IMAGE');
        return;
      }

      if (!isAllowedCloudinaryImageUrl(photoUrl)) {
        sendError(
          res,
          'Image URL must be an HTTPS res.cloudinary.com URL under the configured cloud name.',
          400,
          'INVALID_IMAGE_URL'
        );
        return;
      }

      const upload = await prisma.upload.findUnique({
        where: { url: photoUrl },
        select: { userId: true },
      });
      if (!upload || (req.user?.role === 'CITIZEN' && upload.userId !== req.user.id)) {
        sendError(res, 'Image URL must reference your uploaded file.', 400, 'UNKNOWN_UPLOAD');
        return;
      }

      const result = await AIService.analyzeImageForCategory(photoUrl);
      sendSuccess(res, result, 'Image classified successfully.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Image classification failed';
      sendError(res, msg, 500, 'CLASSIFICATION_FAILED');
    }
  }

  public static async healthCheck(req: Request, res: Response, next: NextFunction) {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        sendError(res, 'GEMINI_API_KEY not configured.', 503, 'AI_UNAVAILABLE');
        return;
      }
      const ping = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: 'Reply with the word OK only.',
        config: { httpOptions: { timeout: 10_000 } },
      });
      const text = (ping.text ?? '').trim();
      sendSuccess(res, { status: 'ok', response: text, model: env.GEMINI_MODEL }, 'Gemini reachable.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gemini quota or connection error';
      sendError(res, msg, 503, 'AI_QUOTA_OR_KEY_ERROR');
    }
  }
}

