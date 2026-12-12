import { API_URL, api, request } from '../services/api';
import { resolveSafeMediaUrl } from './mediaUrl';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const DIRECT_PUT_TIMEOUT_MS = 45_000;

const contentTypeForExtension = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

const normalizeMimeType = (mimeType) => {
  const normalized = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (normalized === 'image/jpg') return 'image/jpeg';
  return normalized;
};

async function hasExpectedMagicBytes(blob, contentType) {
  if (typeof blob.slice !== 'function' || typeof blob.slice(0, 12).arrayBuffer !== 'function') {
    return true;
  }
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (contentType === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
  }
  if (contentType === 'image/png') {
    return bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47;
  }
  if (contentType === 'image/gif') {
    return bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38;
  }
  if (contentType === 'image/webp') {
    return bytes.length >= 12
      && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  }
  if (contentType === 'application/pdf') {
    return bytes.length >= 5
      && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2D;
  }
  return false;
}

const isAllowedBlobHost = (hostname) => {
  const normalized = String(hostname || '').toLowerCase();
  return normalized === 'blob.vercel-storage.com' || normalized.endsWith('.blob.vercel-storage.com');
};

async function readSelectedFile(file, requestedName) {
  let selected = file;
  let filename = requestedName || (typeof file?.name === 'string' ? file.name : '');

  if (typeof file === 'string') {
    let blobUrl;
    try {
      blobUrl = new URL(file, window.location.href);
    } catch {
      throw new Error('اختر ملفاً من هذا الجهاز لرفعه.');
    }
    if (blobUrl.protocol !== 'blob:' || blobUrl.origin !== window.location.origin) {
      throw new Error('اختر ملفاً من هذا الجهاز لرفعه.');
    }
    const response = await fetch(blobUrl.href);
    if (!response.ok) throw new Error('تعذر قراءة الملف المختار.');
    selected = await response.blob();
  }

  if (!selected || typeof selected.size !== 'number') {
    throw new Error('اختر ملفاً من هذا الجهاز لرفعه.');
  }
  if (!filename.trim()) {
    const extension = Object.entries(contentTypeForExtension)
      .find(([, type]) => type === normalizeMimeType(selected.type))?.[0] || '';
    filename = `church-file${extension ? `.${extension}` : ''}`;
  }
  return { selected, filename };
}

export async function uploadMediaFile(file, requestedName = '') {
  if (!file) return '';
  const { selected, filename } = await readSelectedFile(file, requestedName);
  if (selected.size <= 0) throw new Error('اختر ملفاً غير فارغ.');
  if (selected.size > MAX_FILE_BYTES) {
    throw new Error('حجم الملف يتجاوز الحد الأقصى المسموح (5 ميجابايت).');
  }

  const extension = filename.split('.').pop()?.toLowerCase() || '';
  const contentType = contentTypeForExtension[extension];
  if (!contentType) {
    throw new Error('يرجى اختيار ملف بصيغة JPEG أو PNG أو WebP أو GIF أو PDF.');
  }

  const declaredType = normalizeMimeType(selected.type);
  if (declaredType && declaredType !== contentType) {
    throw new Error('نوع الملف لا يطابق امتداده. يرجى اختيار ملف بصيغة JPEG أو PNG أو WebP أو GIF أو PDF.');
  }

  if (!(await hasExpectedMagicBytes(selected, contentType))) {
    throw new Error('محتوى الملف لا يطابق صيغته المعلنة. يرجى اختيار ملف صالح.');
  }

  let session;
  try {
    session = await api.createMediaUploadSession(filename, contentType);
  } catch (error) {
    if (error?.status !== 503 || !/connect a vercel blob store/i.test(error.message || '')) {
      throw error;
    }

    // Small uploads can still be stored by the API while Blob is not connected.
    const body = new FormData();
    body.append('file', selected, filename);
    const response = await request('/media', {
      method: 'POST',
      body,
      timeoutMs: DIRECT_PUT_TIMEOUT_MS,
    });
    const safeUrl = resolveSafeMediaUrl(response?.data?.url, API_URL);
    if (!safeUrl || safeUrl.protocol === 'blob:') {
      throw new Error('تعذر إنشاء رابط آمن للملف المرفوع.');
    }
    return safeUrl.href;
  }

  // The API has already issued a narrowly scoped, short-lived PUT URL. Upload
  // directly to Blob instead of asking the browser SDK to mint a second URL.
  let uploadUrl;
  try {
    uploadUrl = new URL(session.uploadUrl);
  } catch {
    throw new Error('عنوان رفع الملف غير صالح.');
  }
  if (uploadUrl.protocol !== 'https:' || !isAllowedBlobHost(uploadUrl.hostname)) {
    throw new Error('عنوان رفع الملف غير صالح.');
  }

  const controller = new AbortController();
  const timeout = typeof setTimeout === 'undefined'
    ? null
    : setTimeout(() => controller.abort(), DIRECT_PUT_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: selected,
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('انتهت مهلة رفع الملف. تحقق من الاتصال ثم حاول مجدداً.');
    }
    throw new Error('فشل رفع الملف. يرجى المحاولة مرة أخرى.');
  } finally {
    if (timeout !== null) clearTimeout(timeout);
  }

  const uploaded = await response.json().catch(() => ({}));
  if (!response.ok || typeof uploaded.url !== 'string') {
    throw new Error(uploaded.message || 'فشل رفع الملف. يرجى المحاولة مرة أخرى.');
  }

  let uploadedUrl;
  try {
    uploadedUrl = new URL(uploaded.url);
  } catch {
    throw new Error('رابط الملف المرفوع غير صالح.');
  }
  if (uploadedUrl.protocol !== 'https:' || !isAllowedBlobHost(uploadedUrl.hostname)) {
    throw new Error('رابط الملف المرفوع غير صالح.');
  }

  const asset = await api.completeMediaUpload(session.id, uploadedUrl.href);
  const storedUrl = asset?.url || `${API_URL}/media/${asset?.id || ''}`;
  const safeUrl = resolveSafeMediaUrl(storedUrl, API_URL);
  if (!safeUrl || safeUrl.protocol === 'blob:') {
    throw new Error('تعذر إنشاء رابط آمن للملف المرفوع.');
  }
  return safeUrl.href;
}
