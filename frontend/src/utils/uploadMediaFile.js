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
      .find(([, type]) => type === selected.type)?.[0] || '';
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
    return response.data.url;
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

  const asset = await api.completeMediaUpload(session.id, uploaded.url);
  const storedUrl = asset?.url || `${API_URL}/media/${asset?.id || ''}`;
  const safeUrl = resolveSafeMediaUrl(storedUrl, API_URL);
  if (!safeUrl || safeUrl.protocol === 'blob:') {
    throw new Error('تعذر إنشاء رابط آمن للملف المرفوع.');
  }
  return storedUrl;
}
