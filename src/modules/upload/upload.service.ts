import 'dotenv/config';
import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import type { Request } from 'express';
import { StorageService } from '../../common/storage/storage.service.js';

/**
 * Lista blanca de tipos. HTML, SVG, JS, etc. quedan fuera: si se sirven desde
 * el mismo dominio del API permiten ejecutar código en el navegador (XSS).
 * La extensión del archivo guardado sale del tipo validado, no del nombre original.
 */
const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

/** Comprueba la "firma" binaria del archivo: el mimetype lo decide el cliente. */
function looksLike(mime: string, buf: Buffer): boolean {
  if (!buf || buf.length < 12) return false;
  const hex = buf.subarray(0, 12).toString('hex');
  const ascii = buf.subarray(0, 12).toString('latin1');
  switch (mime) {
    case 'image/jpeg':
      return hex.startsWith('ffd8ff');
    case 'image/png':
      return hex.startsWith('89504e470d0a1a0a');
    case 'image/gif':
      return ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a');
    case 'image/webp':
      return ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP';
    case 'image/avif':
    case 'video/mp4':
      return ascii.slice(4, 8) === 'ftyp';
    case 'video/webm':
      return hex.startsWith('1a45dfa3');
    default:
      return false;
  }
}

@Injectable()
export class UploadService {
  constructor(private readonly storage: StorageService) {}

  async upload(req: Request, file: Express.Multer.File) {
    if (!file) throw new BadRequestException({ error: 'no_file' });
    const mime = String(file.mimetype || '').toLowerCase();
    const ext = ALLOWED_TYPES[mime];
    if (!ext || !looksLike(mime, file.buffer)) {
      throw new BadRequestException({ error: 'file_type_not_allowed' });
    }

    try {
      const baseFolder = process.env.GCS_UPLOAD_FOLDER || 'mrsmartservice';
      const subFolder = String(file.mimetype || '').startsWith('video/') ? 'videos' : 'images';

      const result = await this.storage.uploadBuffer({
        buffer: file.buffer,
        originalname: `upload${ext}`,
        mimetype: mime,
        folder: `${baseFolder}/${subFolder}`,
      });

      let publicUrl: any = result.url;

      // Si es fallback local, convertimos a URL absoluta del API
      const publicApi = String(process.env.PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
      if (typeof publicUrl === 'string' && publicUrl.startsWith('/uploads/') && publicApi) {
        publicUrl = `${publicApi}${publicUrl}`;
      } else if (typeof publicUrl === 'string' && publicUrl.startsWith('/uploads/')) {
        const proto = String(req.headers['x-forwarded-proto'] || (req as any).protocol || 'http')
          .split(',')[0]
          .trim();
        const host = String(req.headers['x-forwarded-host'] || req.get('host') || '')
          .split(',')[0]
          .trim();
        publicUrl = host ? `${proto}://${host}${publicUrl}` : publicUrl;
      }

      return { url: publicUrl, object: (result as any).object };
    } catch (e: any) {
      console.error('upload_failed:', e?.message || e);
      throw new InternalServerErrorException({ error: 'upload_failed' });
    }
  }
}
