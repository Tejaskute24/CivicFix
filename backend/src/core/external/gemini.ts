// backend/src/core/external/gemini.ts
import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const IMAGE_FETCH_TIMEOUT_MS = 10_000; // 10 seconds
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

let genAI: GoogleGenAI | null = null;

if (!env.GEMINI_API_KEY) {
  console.warn('⚠️ GEMINI_API_KEY not set — AI features will use fallback mode.');
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!env.GEMINI_API_KEY) {
    return null;
  }
  if (!genAI) {
    genAI = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }
  return genAI;
}

/**
 * Validates that an image URL is HTTPS, hosted on res.cloudinary.com,
 * and scoped to our configured CLOUDINARY_CLOUD_NAME.
 */
export function isAllowedCloudinaryImageUrl(imageUrl: string): boolean {
  try {
    const parsed = new URL(imageUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname !== 'res.cloudinary.com') return false;
    if (!env.CLOUDINARY_CLOUD_NAME) return false;
    return parsed.pathname.startsWith(`/${env.CLOUDINARY_CLOUD_NAME}/`);
  } catch {
    return false;
  }
}

/**
 * Fetches an image from a validated Cloudinary URL and returns it as a base64 inlineData part
 * for Gemini Vision. Enforces HTTPS, cloud-name allowlist, no redirects, 10s timeout, 5 MB cap,
 * and jpeg/png/webp content-type.
 */
export async function urlToInlinePart(imageUrl: string) {
  if (!isAllowedCloudinaryImageUrl(imageUrl)) {
    throw new Error('Image URL must be an HTTPS res.cloudinary.com URL under the configured cloud name.');
  }

  const response = await fetch(imageUrl, {
    redirect: 'error',
    signal: AbortSignal.timeout(IMAGE_FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch image: ${imageUrl} (Status ${response.status})`);
  }

  const rawContentType = response.headers.get('content-type') || '';
  const mimeType = rawContentType.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error(`Unsupported image content-type: ${mimeType || 'unknown'}`);
  }

  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
      throw new Error(`Image exceeds maximum allowed size of 5 MB (${contentLength} bytes).`);
    }
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error(`Image exceeds maximum allowed size of 5 MB (${buffer.byteLength} bytes).`);
  }

  const base64 = Buffer.from(buffer).toString('base64');
  return {
    inlineData: {
      data: base64,
      mimeType,
    },
  };
}
