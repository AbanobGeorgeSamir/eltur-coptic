import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';

const CACHE_TTL_MS = 60_000;
const groupsCache = new Map();
const inFlightRequests = new Map();
let cacheGeneration = 0;

const cacheKey = (grade, admin, includeInactive) => `${admin ? 'admin' : 'public'}:${grade || ''}:${includeInactive ? '1' : '0'}`;

export function invalidateMeetingGroupsCache(grade = null) {
  cacheGeneration += 1;
  if (!grade) {
    groupsCache.clear();
    inFlightRequests.clear();
    return;
  }
  for (const key of groupsCache.keys()) {
    if (key.includes(`:${grade}:`)) groupsCache.delete(key);
  }
  for (const key of inFlightRequests.keys()) {
    if (key.includes(`:${grade}:`)) inFlightRequests.delete(key);
  }
}

async function fetchMeetingGroupsCached(grade, admin, includeInactive, { force = false } = {}) {
  const key = cacheKey(grade, admin, includeInactive);
  if (!force) {
    const cached = groupsCache.get(key);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      return cached.data;
    }
    if (inFlightRequests.has(key)) {
      return inFlightRequests.get(key);
    }
  }
  const generation = cacheGeneration;
  const promise = (admin
    ? api.adminMeetingGroups(grade, includeInactive)
    : api.meetingGroups(grade))
    .then((items) => {
      const list = Array.isArray(items) ? items : [];
      if (generation === cacheGeneration) {
        groupsCache.set(key, { data: list, fetchedAt: Date.now() });
      }
      return list;
    })
    .finally(() => {
      if (inFlightRequests.get(key) === promise) {
        inFlightRequests.delete(key);
      }
    });
  inFlightRequests.set(key, promise);
  return promise;
}

export function useMeetingGroups(grade, { admin = true, includeInactive = true, enabled = true, allowAll = false, refreshKey = 0 } = {}) {
  const key = cacheKey(grade, admin, includeInactive);
  const shouldFetch = Boolean(enabled && (grade || allowAll));
  const rawCached = shouldFetch ? groupsCache.get(key) : null;
  const initialCached = rawCached && Date.now() - rawCached.fetchedAt < CACHE_TTL_MS ? rawCached : null;
  const [groups, setGroups] = useState(() => (initialCached ? initialCached.data : []));
  const [loading, setLoading] = useState(() => Boolean(shouldFetch && !initialCached));
  const [error, setError] = useState('');
  const prevRefreshKeyRef = useRef(refreshKey);

  useEffect(() => {
    let active = true;
    const forceRefresh = prevRefreshKeyRef.current !== refreshKey;
    prevRefreshKeyRef.current = refreshKey;

    if (!shouldFetch) {
      setGroups([]);
      setLoading(false);
      setError('');
      return () => { active = false; };
    }

    if (!forceRefresh) {
      const existing = groupsCache.get(key);
      if (existing && Date.now() - existing.fetchedAt < CACHE_TTL_MS) {
        setGroups(existing.data);
        setLoading(false);
        setError('');
        return () => { active = false; };
      }
    }

    setLoading(true);
    setError('');
    fetchMeetingGroupsCached(grade, admin, includeInactive, { force: forceRefresh })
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
