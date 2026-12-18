const isProd = Boolean(import.meta.env?.PROD);
const defaultApiUrl = isProd
  ? '/api'
  : 'http://localhost:8000/api';

const API_URL = (isProd ? defaultApiUrl : (import.meta.env?.VITE_API_URL || defaultApiUrl)).replace(/\/+$/, '');
const TOKEN_KEY = 'eltor_coptic_token';

const createRequestId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}-request`;
};

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const inFlightGets = new Map();

export async function request(path, { method = 'GET', body, timeoutMs = 15000, signal } = {}) {
  const dedupeKey = method === 'GET' && body === undefined && !signal ? path : null;
  if (dedupeKey && inFlightGets.has(dedupeKey)) {
    return inFlightGets.get(dedupeKey);
  }
  const exec = (async () => {
  let response;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort(signal.reason);

  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeout = typeof setTimeout === 'undefined' || !timeoutMs
    ? null
    : setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      signal: controller.signal,
      credentials: 'include',
      headers: {
        ...(body === undefined || isFormData ? {} : { 'Content-Type': 'application/json' }),
        'X-Requested-With': 'XMLHttpRequest',
        'X-Session-Transport': 'cookie',
      },
      ...(body === undefined ? {} : { body: isFormData ? body : JSON.stringify(body) }),
    });
  } catch (error) {
    if (error?.name === 'AbortError' || controller.signal.aborted) {
      if (!timedOut && signal?.aborted) {
        const abortError = new Error('Aborted');
        abortError.name = 'AbortError';
        throw abortError;
      }
      throw new ApiError('انتهت مهلة الاتصال بالخادم. تحقق من اتصال الإنترنت ثم حاول مجدداً.', 0);
    }
    throw new ApiError('تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت ثم حاول مجدداً.', 0);
  } finally {
    if (timeout !== null) clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (
      response.status === 401
      && typeof window !== 'undefined'
      && !path.startsWith('/auth/login')
      && !path.startsWith('/auth/me')
    ) {
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    }
    const fallbackMessage = response.status >= 500 && data === null
      ? 'الخادم غير متاح حالياً. يرجى المحاولة مرة أخرى بعد قليل.'
      : 'حدث خطأ أثناء تنفيذ الطلب.';
    throw new ApiError(data?.message || fallbackMessage, response.status);
  }
  return data ?? {};
  })();
  if (dedupeKey) {
    inFlightGets.set(dedupeKey, exec);
    exec.finally(() => inFlightGets.delete(dedupeKey)).catch(() => {});
  }
  return exec;
}

export const api = {
  login: (name, password, options = {}) => request('/auth/login', { ...options, method: 'POST', body: { name, password } }),
  register: (payload, options = {}) => request('/auth/register', { ...options, method: 'POST', body: payload }),
  me: (options = {}) => request('/auth/me', options),
  grades: (options = {}) => request('/grades', options).then((res) => res.data || []),
  administrators: (options = {}) => request('/administrators', options).then((res) => res.data || []),
  administratorCandidates: (query, offset = 0, options = {}) => request(`/administrator-candidates?q=${encodeURIComponent(query)}&offset=${offset}`, options).then((res) => ({
    data: res.data || [],
    hasMore: res.hasMore === true,
  })),
  createAdministrator: (payload) => request('/administrators', { method: 'POST', body: payload }),
  updateAdministrator: (id, payload) => request(`/administrators/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
  deleteAdministrator: (id) => request(`/administrators/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  logout: () => request('/auth/logout', { method: 'POST', body: {}, timeoutMs: 5000 }),
  updateProfile: (payload) => request('/users/me', { method: 'PATCH', body: payload }),
  changePassword: (currentPassword, newPassword) => request('/users/me/password', {
    method: 'PATCH',
    body: { currentPassword, newPassword },
  }),
  deleteAccount: (password) => request('/users/me', { method: 'DELETE', body: { password } }),
  featuredVerse: (options = {}) => {
    const { grade, ...rest } = options;
    const query = grade !== undefined ? `?grade=${encodeURIComponent(grade)}` : '';
    return request(`/featured-verse${query}`, rest).then((res) => res.data || null);
  },
  saveFeaturedVerse: (payload) => request('/featured-verse', {
    method: 'PUT',
    body: { ...payload, requestId: createRequestId() },
  }),
  deleteFeaturedVerse: (grade) => request(`/featured-verse?grade=${encodeURIComponent(grade)}`, { method: 'DELETE' }),
  dailyReading: (options = {}) => {
    const { grade, ...rest } = options;
    const query = grade !== undefined ? `?grade=${encodeURIComponent(grade)}` : '';
    return request(`/daily-reading${query}`, rest).then((res) => res.data || null);
  },
  saveDailyReading: (payload) => request('/daily-reading', { method: 'PUT', body: payload }),
  deleteDailyReading: (grade) => request(`/daily-reading?grade=${encodeURIComponent(grade)}`, { method: 'DELETE' }),
  posts: (type, options = {}) => {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (options.includeUnpublished) params.set('includeUnpublished', '1');
    return request(`/ministry/posts${params.size ? `?${params}` : ''}`, { signal: options.signal }).then((res) => res.data || []);
  },
  postsPage: async (type, page = 1, limit = 18, options = {}) => {
    const response = await request(`/ministry/posts?type=${encodeURIComponent(type)}&page=${page}&limit=${limit}`, options);
    if (response.pagination) return response;
    const posts = Array.isArray(response.data) ? response.data : [];
    const looksUnpaginated = page === 1 && posts.length > limit;
    const data = looksUnpaginated ? posts.slice(0, limit) : posts;
    return {
      ...response,
      data,
      pagination: { page, limit, hasMore: looksUnpaginated || posts.length === limit },
    };
  },
  upcomingLiturgies: (limit = 2, options = {}) => request(`/ministry/posts?type=liturgy&upcoming=1&limit=${limit}`, options).then((res) => res.data || []),
  createMediaUploadSession: (filename, contentType) => request('/media/upload-session', {
    method: 'POST',
    body: { filename, contentType },
  }).then((res) => res.data),
  completeMediaUpload: (id, blobUrl) => request(`/media/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    body: { blobUrl },
  }).then((res) => res.data),
  createPost: (payload) => request('/ministry/posts', { method: 'POST', body: payload }),
  updatePost: (id, payload) => request(`/ministry/posts/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
  deletePost: (id) => request(`/ministry/posts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  students: (options = {}) => request('/students', options).then((res) => res.data || []),
  unassignedStudents: (options = {}) => request('/students/unassigned', options).then((res) => res.data || []),
  assignStudent: (id) => request(`/students/${encodeURIComponent(id)}/assign`, { method: 'POST', body: {} }),
  rejectStudent: (id) => request(`/students/${encodeURIComponent(id)}/reject`, { method: 'POST', body: {} }),
  deleteStudent: (id) => request(`/students/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  updateStudent: (id, payload) => request(`/students/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
  tasks: (options = {}) => request('/tasks', options).then((res) => res.data || []),
  createTasks: (payload) => request('/tasks', { method: 'POST', body: payload }),
  updateTaskAudience: (id, payload) => request(`/tasks/${encodeURIComponent(id)}/audience`, { method: 'PATCH', body: payload }),
  deleteTask: (id) => request(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  completeTask: (id, completionNote = '') => request(`/tasks/${encodeURIComponent(id)}/complete`, { method: 'PATCH', body: { completionNote } }),
  tripRegistrations: (options = {}) => request('/trip-registrations', options).then((res) => res.data || []),
  registerForTrip: (id) => request(`/trips/${encodeURIComponent(id)}/register`, { method: 'POST', body: {} }),
  updateTripPayment: (id, amountPaid) => request(`/trip-registrations/${encodeURIComponent(id)}/payment`, { method: 'PATCH', body: { amountPaid } }),
  deleteTripRegistration: (id) => request(`/trip-registrations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  attendance: (options = {}) => {
    const params = new URLSearchParams();
    if (options.page) params.set('page', String(options.page));
    if (options.limit) params.set('limit', String(options.limit));
    if (options.studentId) params.set('studentId', options.studentId);
    if (options.date) params.set('date', options.date);
    if (options.grade) params.set('grade', options.grade);
    const query = params.size ? `?${params}` : '';
    return request(`/attendance${query}`, { signal: options.signal }).then((res) => res.data || []);
  },
  attendancePage: (page = 1, limit = 200, options = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (options.date) params.set('date', options.date);
    if (options.grade) params.set('grade', options.grade);
    return request(`/attendance?${params}`, { signal: options.signal });
  },
  attendanceSummary: (options = {}) => request('/attendance/summary', options).then((res) => res.data || { overall: null, students: [] }),
  saveAttendance: async (records) => {
    let savedCount = 0;
    for (let index = 0; index < records.length; index += 200) {
      const chunk = records.slice(index, index + 200);
      try {
        await request('/attendance', { method: 'POST', body: { records: chunk } });
        savedCount += chunk.length;
      } catch (error) {
        if (savedCount > 0 && error instanceof ApiError) {
          error.savedCount = savedCount;
          error.message = `تم حفظ ${savedCount} من أصل ${records.length} سجل قبل تعذر إكمال الحفظ: ${error.message}`;
        }
        throw error;
      }
    }
    return { savedCount };
  },
  confessions: (options = {}) => request('/confessions', options).then((res) => res.data || []),
  createConfession: (payload) => request('/confessions', { method: 'POST', body: payload }),
  updateConfession: (id, payload) => request(`/confessions/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
  prayerChecklists: (date, options = {}) => request(`/prayer-checklists?date=${encodeURIComponent(date)}`, options).then((res) => res.data || []),
  savePrayerChecklist: (payload) => request('/prayer-checklists', { method: 'POST', body: payload }),
  updatePrayerChecklist: (studentId, payload) => request(`/prayer-checklists/${encodeURIComponent(studentId)}`, { method: 'PATCH', body: payload }),
  quizzes: (options = {}) => request('/quizzes', options).then((res) => res.data || []),
  quizAttempts: (options = {}) => request('/quiz-attempts', options).then((res) => res.data || []),
  quizResults: (id, options = {}) => request(`/quizzes/${encodeURIComponent(id)}/results`, options).then((res) => res.data || []),
  createQuiz: (payload) => request('/quizzes', { method: 'POST', body: payload }),
  deleteQuiz: (id) => request(`/quizzes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  updateQuizAudience: (id, payload) => request(`/quizzes/${encodeURIComponent(id)}/audience`, { method: 'PATCH', body: payload }),
  submitQuiz: (id, answers) => request(`/quizzes/${encodeURIComponent(id)}/submit`, { method: 'POST', body: { answers } }),
  contact: (options = {}) => request('/contact', options),
  notifications: (options = {}) => request('/notifications', options).then((res) => res.data || []),
  notificationPreferences: (options = {}) => request('/notification-preferences', options).then((res) => res.data || { verseUpdates: true }),
  updateNotificationPreferences: (payload) => request('/notification-preferences', { method: 'PATCH', body: payload }).then((res) => res.data || payload),
};

export { API_URL, TOKEN_KEY };
