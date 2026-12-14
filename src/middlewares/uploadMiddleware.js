import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { AppError } from '../utils/validators.js';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const UPLOADS_ROOT = fileURLToPath(new URL('../../uploads', import.meta.url));

function createImageUploader(subfolder) {
  const destinationDir = path.join(UPLOADS_ROOT, subfolder);
  mkdirSync(destinationDir, { recursive: true });

  const storage = multer.diskStorage({
    destination(_req, _file, cb) {
      cb(null, destinationDir);
    },
    filename(_req, file, cb) {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
      const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${safeExt}`;
      cb(null, uniqueName);
    },
  });

  return multer({
    storage,
    limits: { fileSize: MAX_IMAGE_SIZE_BYTES },
    fileFilter(_req, file, cb) {
      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        return cb(
          new AppError('Format file harus berupa gambar JPG, PNG, atau WebP', 400, [
            { field: 'image', message: 'Format file tidak didukung. Gunakan JPG, PNG, atau WebP.' },
          ])
        );
      }
      return cb(null, true);
    },
  });
}

export const uploadProductImage = createImageUploader('products').single('image');
export const uploadBannerImage = createImageUploader('banners').single('image');

const SPREADSHEET_EXTENSIONS = new Set(['.xlsx', '.csv']);
const MAX_SPREADSHEET_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Unggah berkas Excel/CSV ke memori (tidak disimpan ke disk) untuk impor stok massal.
 */
export const uploadSpreadsheet = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SPREADSHEET_SIZE_BYTES },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!SPREADSHEET_EXTENSIONS.has(ext)) {
      return cb(
        new AppError('Format berkas harus .xlsx atau .csv', 400, [
          { field: 'file', message: 'Gunakan berkas Excel (.xlsx) atau CSV (.csv)' },
        ])
      );
    }
    return cb(null, true);
  },
}).single('file');

/**
 * Unggah beberapa foto galeri produk sekaligus (maksimal 4 berkas per permintaan).
 */
export const uploadProductGallery = createImageUploader('products').array('images', 4);
