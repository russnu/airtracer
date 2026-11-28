import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

import {
  detectImageMimeType,
  MAX_PHOTO_SIZE_BYTES,
} from '../../src/service-photo/utils/image-file.util';

import { SamplePhoto } from './sample-data';

const BUCKET = 'service-photos';
const PHOTO_DIR = join(__dirname, 'trial-assets');
const PHOTO_NAMES = [
  'visit-1-photo.jpg',
  'visit-1-photo.jpeg',
  'visit-1-photo.png',
  'visit-1-photo.webp',
];

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export interface TrialPhotoFile {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}

// The photo shown on visit 1. It is supplied by the researchers, not
// generated, and checked against the same rules as an uploaded photo.
export function readTrialPhoto(): TrialPhotoFile {
  const fileName = PHOTO_NAMES.find((name) =>
    existsSync(join(PHOTO_DIR, name)),
  );

  if (!fileName) {
    throw new Error(
      `Put the visit 1 photo at ${join(PHOTO_DIR, 'visit-1-photo.jpg')} ` +
        '(.jpeg, .png or .webp also work)',
    );
  }

  const buffer = readFileSync(join(PHOTO_DIR, fileName));
  const mimeType = detectImageMimeType(buffer);

  if (!mimeType) {
    throw new Error(`${fileName} is not a JPEG, PNG or WebP image`);
  }

  if (buffer.length > MAX_PHOTO_SIZE_BYTES) {
    throw new Error(`${fileName} is larger than 10 MB`);
  }

  return { buffer, mimeType, fileName };
}

// One copy per unit, so removing the photo from one unit's record can
// never delete the file another unit shows.
export function trialPhotoKey(serialNumber: string, photo: TrialPhotoFile) {
  return `trial/${serialNumber}/visit-1${EXTENSIONS[photo.mimeType]}`;
}

export function trialPhotoSample(
  serialNumber: string,
  photo: TrialPhotoFile,
): Omit<SamplePhoto, 'uploadedAt'> {
  return {
    fileName: photo.fileName,
    storageKey: trialPhotoKey(serialNumber, photo),
    mimeType: photo.mimeType,
    fileSize: photo.buffer.length,
    caption: 'Clogged drain line and dusty filter',
  };
}

// Uploads before the database transaction. The keys are fixed, so a later
// run overwrites the same files instead of adding new ones.
export async function uploadTrialPhotos(
  serialNumbers: string[],
  photo: TrialPhotoFile,
) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;

  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set');
  }

  const supabase = createClient(url, key);

  for (const serialNumber of serialNumbers) {
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(trialPhotoKey(serialNumber, photo), photo.buffer, {
        contentType: photo.mimeType,
        upsert: true,
      });

    if (error) {
      throw new Error(
        `Uploading the ${serialNumber} photo failed: ${error.message}`,
      );
    }
  }

  console.log(`✓ Uploaded the visit 1 photo for ${serialNumbers.length} units`);
}
