import { useEffect, useState } from 'react';
import { api } from '../services/api';

const CACHE_TTL_MS = 60_000;
const groupsCache = new Map();
const inFlightRequests = new Map();

const cacheKey = (grade, admin, includeInactive) => `${admin ? 'admin' : 'public'}:${grade || ''}:${includeInactive ? '1' : '0'}`;

export function invalidateMeetingGroupsCache(grade = null) {
  if (!grade) {
    groupsCache.clear();
    return;
  }
  for (const key of groupsCache.keys()) {
    if (key.includes(`:${grade}:`)) groupsCache.delete(key);
  }
}

async function fetchMeetingGroupsCached(grade, admin, includeInactive) {
  const key = cacheKey(grade, admin, includeInactive);
  const cached = groupsCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.data;
  }
  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }
  const promise = (admin
    ? api.adminMeetingGroups(grade, includeInactive)
    : api.meetingGroups(grade))
    .then((items) => {
      const list = Array.isArray(items) ? items : [];
      groupsCache.set(key, { data: list, fetchedAt: Date.now() });
      return list;
    })
    .finally(() => {
      inFlightRequests.delete(key);
    });
  inFlightRequests.set(key, promise);
  return promise;
}

export function useMeetingGroups(grade, { admin = true, includeInactive = true, enabled = true, allowAll = false, refreshKey = 0 } = {}) {
  const key = cacheKey(grade, admin, includeInactive);
  const shouldFetch = Boolean(enabled && (grade || allowAll));
  const initialCached = shouldFetch ? groupsCache.get(key) : null;
  const [groups, setGroups] = useState(() => (initialCached ? initialCached.data : []));
  const [loading, setLoading] = useState(() => Boolean(shouldFetch && !initialCached));
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!shouldFetch) {
      setGroups([]);
      setLoading(false);
      setError('');
      return () => { active = false; };
    }

    const existing = groupsCache.get(key);
    if (existing && Date.now() - existing.fetchedAt < CACHE_TTL_MS) {
      setGroups(existing.data);
      setLoading(false);
      setError('');
      return () => { active = false; };
    }

    setLoading(true);
    setError('');
    fetchMeetingGroupsCached(grade, admin, includeInactive)
      .then((items) => {
        if (!active) return;
        setGroups(items);
        setError('');
      })
      .catch((requestError) => {
        if (!active) return;
        setGroups([]);
        setError(requestError?.message || 'تعذر تحميل الاجتماعات.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [grade, admin, includeInactive, shouldFetch, key, refreshKey]);

  return { groups, loading, error };
}
