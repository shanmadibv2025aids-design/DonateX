import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';

const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads');
const SAFE_KEY_REGEX = /^[a-f0-9-]+\.(jpg|jpeg|png|webp|pdf|txt)$/i;

function isCloudinaryConfigured(): boolean {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
  );
}

if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export interface StoredFileResult {
  storageProvider: 'cloudinary' | 'local';
  storageKey: string;
  fileName: string;
  remoteUrl?: string;
}

export async function saveUploadedBuffer(
  buffer: Buffer,
  options: {
    extension: string;
    mimeType: string;
    folder: string;
  }
): Promise<StoredFileResult> {
  const uniqueName = `${crypto.randomUUID()}${options.extension.toLowerCase()}`;

  if (isCloudinaryConfigured()) {
    const resourceType =
      options.mimeType === 'application/pdf' || options.mimeType === 'text/plain'
        ? 'raw'
        : 'image';
    const result = await new Promise<{ public_id: string; secure_url: string }>(
      (resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: `donatex/${options.folder}`,
            public_id: uniqueName.replace(/\.[^.]+$/, ''),
            resource_type: resourceType,
          },
          (error, uploadResult) => {
            if (error || !uploadResult) {
              return reject(error ?? new Error('Cloudinary upload failed'));
            }
            resolve({
              public_id: uploadResult.public_id,
              secure_url: uploadResult.secure_url,
            });
          }
        );
        stream.end(buffer);
      }
    );

    return {
      storageProvider: 'cloudinary',
      storageKey: result.public_id,
      fileName: uniqueName,
      remoteUrl: result.secure_url,
    };
  }

  await fs.mkdir(UPLOAD_ROOT, { recursive: true });
  const destination = path.resolve(UPLOAD_ROOT, uniqueName);
  if (!destination.startsWith(UPLOAD_ROOT + path.sep)) {
    throw new AppError('Invalid storage destination path', 400);
  }

  await fs.writeFile(destination, buffer);
  return {
    storageProvider: 'local',
    storageKey: uniqueName,
    fileName: uniqueName,
  };
}

export async function readLocalStoredFile(storageKey: string): Promise<Buffer> {
  if (!SAFE_KEY_REGEX.test(storageKey)) {
    throw new AppError('Invalid file storage key', 400);
  }

  const target = path.resolve(UPLOAD_ROOT, storageKey);
  if (!target.startsWith(UPLOAD_ROOT + path.sep)) {
    throw new AppError('Path traversal attempt blocked', 403);
  }

  try {
    return await fs.readFile(target);
  } catch {
    throw new AppError('Stored file not found on disk', 404);
  }
}

export async function deleteStoredFile(
  storageProvider: 'cloudinary' | 'local',
  storageKey: string,
  mimeType: string
): Promise<void> {
  if (storageProvider === 'cloudinary' && isCloudinaryConfigured()) {
    const resourceType = mimeType === 'application/pdf' ? 'raw' : 'image';
    await cloudinary.uploader.destroy(storageKey, { resource_type: resourceType }).catch(() => undefined);
    return;
  }

  if (storageProvider === 'local' && SAFE_KEY_REGEX.test(storageKey)) {
    const target = path.resolve(UPLOAD_ROOT, storageKey);
    if (target.startsWith(UPLOAD_ROOT + path.sep)) {
      await fs.unlink(target).catch(() => undefined);
    }
  }
}
