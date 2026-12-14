// src/features/upload/upload.service.ts
import crypto from 'crypto';
import { prisma } from '../../core/database/prisma';
import { uploadBufferToCloudinary } from '../../core/external/cloudinary';
import { AppError } from '../../core/errors/AppError';

function isValidImageMagicBytes(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  return false;
}

export class UploadService {
  public static async uploadImage(
    buffer: Buffer,
    userId: string,
    folder = 'civicfix/complaints'
  ) {
    if (!isValidImageMagicBytes(buffer)) {
      throw new AppError('Invalid image file: only JPEG, PNG, and WebP are allowed.', 400, 'INVALID_IMAGE_BYTES');
    }
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const result = await uploadBufferToCloudinary(buffer, folder);

    await prisma.upload.create({
      data: {
        userId,
        url: result.secure_url,
        publicId: result.public_id,
        sha256,
      },
    });

    return {
      url: result.secure_url,
      publicId: result.public_id,
      format: result.format,
      width: result.width,
      height: result.height,
    };
  }
}
