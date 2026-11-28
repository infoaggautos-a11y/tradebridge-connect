// This file provides the Supabase client, with an automatic in-memory fallback when env vars are not configured.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { brokeredPreviewStorage } from './previewAuthStorage';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function createMockSupabaseClient(): SupabaseClient<Database> {
  const STORAGE_KEY = 'dil_demo_session';
  const tables = new Map<string, Record<string, any>[]>();
  const authListeners = new Set<(event: string, session: any) => void>();

  const getTable = (name: string): Record<string, any>[] => {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name)!;
  };

  const readSession = () => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const writeSession = (session: any) => {
    try {
      if (typeof localStorage === 'undefined') return;
      if (session) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  };

  const notifyAuth = (event: string, session: any) => {
    authListeners.forEach((cb) => {
      try {
        cb(event, session);
      } catch {
        // Ignore listener errors
      }
    });
  };

  const createQueryBuilder = (tableName: string) => {
    const filters: Array<(row: Record<string, any>) => boolean> = [];
    let operation: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let payload: any = null;
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitCount: number | null = null;
    let singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

    const execute = async () => {
      const rows = getTable(tableName);

      if (operation === 'insert') {
        const items = (Array.isArray(payload) ? payload : [payload]).map((item) => ({
          id: item.id || `mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          created_at: item.created_at || new Date().toISOString(),
          ...item,
        }));
        rows.push(...items);
        const result = singleMode !== 'none' ? (items[0] ?? null) : items;
        return { data: result, error: null, count: items.length };
      }

      if (operation === 'upsert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const saved: any[] = [];
        for (const item of items) {
          const idx = item.id ? rows.findIndex((r) => r.id === item.id) : -1;
          const record = {
            id: item.id || `mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            created_at: item.created_at || new Date().toISOString(),
            ...item,
          };
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...record };
            saved.push(rows[idx]);
          } else {
            rows.push(record);
            saved.push(record);
          }
        }
        const result = singleMode !== 'none' ? (saved[0] ?? null) : saved;
        return { data: result, error: null, count: saved.length };
      }

      if (operation === 'update') {
        const updated: any[] = [];
        for (let i = 0; i < rows.length; i++) {
          if (filters.every((fn) => fn(rows[i]))) {
            rows[i] = { ...rows[i], ...payload, updated_at: new Date().toISOString() };
            updated.push(rows[i]);
          }
        }
        const result = singleMode !== 'none' ? (updated[0] ?? null) : updated;
        return { data: result, error: null, count: updated.length };
      }

      if (operation === 'delete') {
        const kept: any[] = [];
        const removed: any[] = [];
        for (const row of rows) {
          if (filters.every((fn) => fn(row))) removed.push(row);
          else kept.push(row);
        }
        tables.set(tableName, kept);
        const result = singleMode !== 'none' ? (removed[0] ?? null) : removed;
        return { data: result, error: null, count: removed.length };
      }

      let matched = rows.filter((row) => filters.every((fn) => fn(row)));
      if (orderCol) {
        const col = orderCol;
        matched = [...matched].sort((a, b) => {
          const av = a[col] ?? '';
          const bv = b[col] ?? '';
          if (av === bv) return 0;
          return (av > bv ? 1 : -1) * (orderAsc ? 1 : -1);
        });
      }
      const totalCount = matched.length;
      if (limitCount !== null) matched = matched.slice(0, limitCount);

      if (singleMode === 'single' || singleMode === 'maybeSingle') {
        return { data: matched[0] ?? null, error: null, count: totalCount };
      }
      return { data: matched, error: null, count: totalCount };
    };

    const builder: any = {
      select: () => {
        if (operation === 'select') operation = 'select';
        return builder;
      },
      insert: (data: any) => {
        operation = 'insert';
        payload = data;
        return builder;
      },
      update: (data: any) => {
        operation = 'update';
        payload = data;
        return builder;
      },
      upsert: (data: any) => {
        operation = 'upsert';
        payload = data;
        return builder;
      },
      delete: () => {
        operation = 'delete';
        return builder;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r[col] !== val);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => Array.isArray(vals) && vals.includes(r[col]));
        return builder;
      },
      gt: (col: string, val: any) => {
        filters.push((r) => r[col] > val);
        return builder;
      },
      gte: (col: string, val: any) => {
        filters.push((r) => r[col] >= val);
        return builder;
      },
      lt: (col: string, val: any) => {
        filters.push((r) => r[col] < val);
        return builder;
      },
      lte: (col: string, val: any) => {
        filters.push((r) => r[col] <= val);
        return builder;
      },
      like: (col: string, pattern: string) => {
        const needle = pattern.replace(/%/g, '');
        filters.push((r) => String(r[col] ?? '').includes(needle));
        return builder;
      },
      ilike: (col: string, pattern: string) => {
        const needle = pattern.replace(/%/g, '').toLowerCase();
        filters.push((r) => String(r[col] ?? '').toLowerCase().includes(needle));
        return builder;
      },
      is: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      or: () => builder,
      not: () => builder,
      filter: () => builder,
      match: (obj: Record<string, any>) => {
        Object.entries(obj).forEach(([k, v]) => filters.push((r) => r[k] === v));
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      range: (from: number, to: number) => {
        limitCount = to - from + 1;
        return builder;
      },
      single: () => {
        singleMode = 'single';
        return builder;
      },
      maybeSingle: () => {
        singleMode = 'maybeSingle';
        return builder;
      },
      then: (resolve: any, reject: any) => execute().then(resolve, reject),
      catch: (reject: any) => execute().catch(reject),
    };

    return builder;
  };

  const mockClient = {
    from: (table: string) => createQueryBuilder(table),
    rpc: async (fnName: string, args?: Record<string, any>) => {
      if (fnName === 'has_role' && args?._role === 'admin') {
        const session = readSession();
        const email = String(session?.user?.email || '').toLowerCase();
        return { data: email.includes('admin'), error: null };
      }
      return { data: null, error: null };
    },
    functions: {
      invoke: async (fnName: string, options?: { body?: any }) => {
        if (fnName === 'check-subscription') {
          return {
            data: { subscribed: false, tier: 'free', subscription_end: null, product_id: null },
            error: null,
          };
        }
        if (fnName === 'register-business' && options?.body) {
          const rows = getTable('business_registrations');
          const record = {
            id: `mock_biz_${Date.now()}`,
            created_at: new Date().toISOString(),
            ...options.body,
          };
          rows.push(record);
          return { data: { success: true, registration: record }, error: null };
        }
        if (fnName === 'notify-event-registration') {
          return {
            data: { success: true, registrationId: `mock_reg_${Date.now()}` },
            error: null,
          };
        }
        return { data: { success: true }, error: null };
      },
    },
    storage: {
      from: () => ({
        upload: async (path: string) => ({ data: { path }, error: null }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
        createSignedUrl: async (path: string) => ({ data: { signedUrl: path }, error: null }),
        download: async () => ({ data: null, error: null }),
        remove: async () => ({ data: [], error: null }),
      }),
    },
    channel: () => ({
      on: function () { return this; },
      subscribe: () => ({ unsubscribe: () => {} }),
    }),
    removeChannel: async () => 'ok',
    auth: {
      getSession: async () => ({ data: { session: readSession() }, error: null }),
      getUser: async () => ({ data: { user: readSession()?.user ?? null }, error: null }),
      onAuthStateChange: (callback: (event: string, session: any) => void) => {
        authListeners.add(callback);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                authListeners.delete(callback);
              },
            },
          },
        };
      },
      signInWithPassword: async ({ email }: { email: string; password?: string }) => {
        const user = {
          id: `demo_${email.replace(/[^a-zA-Z0-9]/g, '_')}`,
          email,
          user_metadata: { name: email.split('@')[0] },
        };
        const session = { user, access_token: 'demo-token', token_type: 'bearer' };
        writeSession(session);
        notifyAuth('SIGNED_IN', session);
        return { data: { user, session }, error: null };
      },
      signUp: async ({ email, options }: { email: string; password?: string; options?: any }) => {
        const user = {
          id: `demo_${email.replace(/[^a-zA-Z0-9]/g, '_')}`,
          email,
          user_metadata: { name: options?.data?.name || email.split('@')[0] },
        };
        const session = { user, access_token: 'demo-token', token_type: 'bearer' };
        writeSession(session);
        notifyAuth('SIGNED_IN', session);
        return { data: { user, session }, error: null };
      },
      signOut: async () => {
        writeSession(null);
        notifyAuth('SIGNED_OUT', null);
        return { error: null };
      },
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      updateUser: async (attrs: any) => {
        const session = readSession();
        if (session?.user) {
          session.user = { ...session.user, ...attrs };
          writeSession(session);
        }
        return { data: { user: session?.user ?? null }, error: null };
      },
    },
  };

  return mockClient as unknown as SupabaseClient<Database>;
}

export const supabase: SupabaseClient<Database> =
  SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
    ? createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          storage: brokeredPreviewStorage(),
          persistSession: true,
          autoRefreshToken: true,
        },
      })
    : createMockSupabaseClient();