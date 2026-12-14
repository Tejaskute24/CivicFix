// src/features/upload/upload.service.ts
import crypto from 'crypto';
import { prisma } from '../../core/database/prisma';
import { uploadBufferToCloudinary } from '../../core/external/cloudinary';

export class UploadService {
  public static async uploadImage(
    buffer: Buffer,
    userId: string,
    folder = 'civicfix/complaints'
  ) {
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
