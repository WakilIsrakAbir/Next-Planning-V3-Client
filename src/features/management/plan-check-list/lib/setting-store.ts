import { useEffect, useState } from 'react';
import { API_BASE } from '@/lib/constants';

export const SESSION_STORAGE_KEYS = [
  'token',
  'user',
  'username',
  'role',
  'permissions',
  'status',
  'sessionExpiresAt',
] as const;

export const SETTING_CACHE_MAX_AGE_MS = 60 * 1000;

export function clearSessionAndRedirectToLogin(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of SESSION_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
  if (!window.location.pathname.includes('/login')) {
    const loginUrl = new URL('/login?expired=true', window.location.origin).toString();
    window.location.assign(loginUrl);
  }
}

export interface SettingStoreConfig<View> {
  label: string;
  endpoint: string;
  maxAgeMs?: number;
  createError: (message: string, status: number, code: string) => Error;
  isView: (data: unknown) => data is View;
}

export interface SettingStore<View, SaveBody> {
  getCached: () => View | null;
  subscribe: (listener: () => void) => () => void;
  load: (options?: { fresh?: boolean }) => Promise<View>;
  save: (body: SaveBody) => Promise<View>;
  useShared: () => { data: View | null; error: string };
}

export function createCachedSettingStore<View, SaveBody>(
  config: SettingStoreConfig<View>
): SettingStore<View, SaveBody> {
  const maxAgeMs = config.maxAgeMs ?? SETTING_CACHE_MAX_AGE_MS;
  const listeners = new Set<() => void>();

  let cached: View | null = null;
  let cachedAt = 0;
  let cachedToken: string | null = null;
  let inFlight: Promise<View> | null = null;
  let writeGeneration = 0;

  const notify = () => {
    listeners.forEach((listener) => listener());
  };

  const readToken = (): string => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem('token') || '';
    } catch {
      return '';
    }
  };

  const resetIfSessionChanged = (token: string) => {
    if (cachedToken !== null && cachedToken !== token) {
      cached = null;
      cachedAt = 0;
      inFlight = null;
      writeGeneration++;
    }
  };

  const getCached = (): View | null => {
    const token = readToken();
    if (!token || (cachedToken !== null && cachedToken !== token)) return null;
    return cached;
  };

  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const request = async (method: 'GET' | 'PUT', body?: SaveBody): Promise<View> => {
    const token = readToken();
    if (!token) {
      cached = null;
      cachedAt = 0;
      cachedToken = null;
      clearSessionAndRedirectToLogin();
      throw config.createError('Your session has ended. Please log in again.', 401, 'SESSION');
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    };

    let response: Response;
    try {
      response = await fetch(`${API_BASE}${config.endpoint}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
      });
    } catch {
      throw config.createError(
        `Cannot reach the server (${API_BASE}). Check the connection and try again.`,
        0,
        'NETWORK'
      );
    }

    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    const parsedObj =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    const serverCode = typeof parsedObj?.code === 'string' ? parsedObj.code : '';
    const serverMessage = typeof parsedObj?.message === 'string' ? parsedObj.message : '';

    if (response.status === 401 || (response.status === 403 && serverCode !== 'PERMISSION')) {
      cached = null;
      cachedAt = 0;
      cachedToken = null;
      clearSessionAndRedirectToLogin();
      throw config.createError('Your session has ended. Please log in again.', response.status, 'SESSION');
    }

    if (response.status === 404 && !serverMessage) {
      throw config.createError(
        `This server does not have the ${config.label} yet. Deploy the updated Next Planning V3 server, then reload this page.`,
        404,
        'NOT_DEPLOYED'
      );
    }

    if (!response.ok) {
      throw config.createError(serverMessage || `Server error ${response.status}.`, response.status, serverCode);
    }

    if (!config.isView(parsed)) {
      throw config.createError(`The server sent an unexpected answer for the ${config.label}.`, 200, '');
    }

    return parsed;
  };

  const load = (options: { fresh?: boolean } = {}): Promise<View> => {
    const fresh = options.fresh === true;
    const token = readToken();
    resetIfSessionChanged(token);

    if (!fresh && token && cached && Date.now() - cachedAt < maxAgeMs) {
      return Promise.resolve(cached);
    }
    if (!fresh && inFlight) {
      return inFlight;
    }

    const startGeneration = writeGeneration;
    const run = request('GET')
      .then((view) => {
        if (writeGeneration === startGeneration) {
          cached = view;
          cachedAt = Date.now();
          cachedToken = readToken();
          notify();
        }
        return cached && writeGeneration !== startGeneration ? cached : view;
      })
      .finally(() => {
        if (inFlight === run) inFlight = null;
      });

    inFlight = run;
    return run;
  };

  const save = async (body: SaveBody): Promise<View> => {
    const view = await request('PUT', body);
    writeGeneration++;
    cached = view;
    cachedAt = Date.now();
    cachedToken = readToken();
    notify();
    return view;
  };

  const useShared = (): { data: View | null; error: string } => {
    const [data, setData] = useState<View | null>(() => getCached());
    const [error, setError] = useState('');

    useEffect(() => {
      setData(getCached());
      const unsub = subscribe(() => {
        setData(getCached());
      });
      let live = true;
      load().then(
        () => {
          if (live) setError('');
        },
        (err: unknown) => {
          if (live) setError(err instanceof Error && err.message ? err.message : `Could not load ${config.label}.`);
        }
      );
      return () => {
        live = false;
        unsub();
      };
    }, []);

    return { data, error };
  };

  return { getCached, subscribe, load, save, useShared };
}
