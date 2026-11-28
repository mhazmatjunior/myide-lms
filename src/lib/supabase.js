import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Mock database to run the app out-of-the-box if Supabase keys aren't set
const DEFAULT_MOCK_COURSES = [
  {
    id: 'course-1',
    title: 'Professional Voiceover Artistry',
    description: 'Learn the fundamentals of breathing, tone control, script analysis, and equipment setup to start your career in professional voice acting.\n\n[depts:Artificial Intelligence,Software Development] [sortOrder:1]',
    thumbnail_url: '🎙️',
    created_at: new Date().toISOString()
  },
  {
    id: 'course-2',
    title: 'Advanced Video Production & Editing',
    description: 'Master cinematic storytelling, multi-camera shoots, color grading, and audio syncing using industry-standard tools.\n\n[depts:Cyber Security,Software Development] [sortOrder:2]',
    thumbnail_url: '🎬',
    created_at: new Date().toISOString()
  },
  {
    id: 'course-3',
    title: 'Corporate Presentation Mastery',
    description: 'Techniques for presenting confidently to corporate clients, building narrative structures, and presenting complex data visually.\n\n[depts:Artificial Intelligence] [sortOrder:3]',
    thumbnail_url: '📊',
    created_at: new Date().toISOString()
  }
];

const DEFAULT_MOCK_MODULES = [
  // Course 1 Modules
  { id: 'mod-1-1', course_id: 'course-1', title: 'Module 1: Introduction to Vocal Anatomy', sort_order: 1 },
  { id: 'mod-1-2', course_id: 'course-1', title: 'Module 2: Microphone Setup & Room Acoustics', sort_order: 2 },
  // Course 2 Modules
  { id: 'mod-2-1', course_id: 'course-2', title: 'Module 1: Cinematic Lighting & Framing', sort_order: 1 }
];

const DEFAULT_MOCK_LESSONS = [
  // Course 1, Module 1
  {
    id: 'lesson-1-1-1',
    module_id: 'mod-1-1',
    title: '1.1: Diaphragmatic Breathing Techniques',
    video_url: 'dQw4w9WgXcQ', // Rickroll as a placeholder YouTube ID
    video_source: 'youtube',
    duration: 212,
    sort_order: 1
  },
  {
    id: 'lesson-1-1-2',
    module_id: 'mod-1-1',
    title: '1.2: Vocal Warm-ups for Resonance',
    video_url: '9Hn2-s_bqpM',
    video_source: 'youtube',
    duration: 320,
    sort_order: 2
  },
  // Course 1, Module 2
  {
    id: 'lesson-1-2-1',
    module_id: 'mod-1-2',
    title: '2.1: Condenser vs. Dynamic Microphones',
    video_url: 'n61ULEU7CO0',
    video_source: 'youtube',
    duration: 180,
    sort_order: 1
  },
  // Course 2, Module 1
  {
    id: 'lesson-2-1-1',
    module_id: 'mod-2-1',
    title: '1.1: Three-Point Lighting Setup',
    video_url: 'j_S9p-Vf6r0',
    video_source: 'youtube',
    duration: 290,
    sort_order: 1
  }
];

const ALL_MOCK_DEPTS = ['Artificial Intelligence', 'Cyber Security', 'Software Development'];

// Helper to simulate asynchronous responses
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const createMockSupabase = () => {
  console.warn('⚠️ Supabase environment variables missing. Falling back to Mock Supabase Client.');

  const isBrowser = typeof window !== 'undefined';
  const memoryStore = new Map();

  const readCollection = (storageKey, fallback) => {
    if (!isBrowser) {
      if (!memoryStore.has(storageKey)) {
        memoryStore.set(storageKey, fallback.map(item => ({ ...item })));
      }
      return memoryStore.get(storageKey);
    }
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch (e) {
        // Fall through to re-initialize malformed storage
      }
    }
    localStorage.setItem(storageKey, JSON.stringify(fallback));
    return fallback.map(item => ({ ...item }));
  };

  const writeCollection = (storageKey, list) => {
    if (isBrowser) {
      localStorage.setItem(storageKey, JSON.stringify(list));
    } else {
      memoryStore.set(storageKey, list);
    }
  };

  const getProfiles = () => {
    const defaultProfiles = [
      { id: 'user-admin', email: 'admin@myide.com', full_name: 'Sarah Connor', role: 'admin', departments: ALL_MOCK_DEPTS, created_at: new Date().toISOString() },
      { id: 'user-student', email: 'student@myide.com', full_name: 'John Doe', role: 'user', departments: ALL_MOCK_DEPTS, created_at: new Date().toISOString() },
      { id: 'user-super', email: 'super@myide.com', full_name: 'Alex Vance', role: 'super_admin', departments: ALL_MOCK_DEPTS, created_at: new Date().toISOString() }
    ];
    const profiles = readCollection('mock_profiles', defaultProfiles);
    const defaultIds = new Set(['user-admin', 'user-student', 'user-super']);
    let migrated = false;
    const normalized = profiles.map(p => {
      if (defaultIds.has(p.id) && p.departments === undefined) {
        migrated = true;
        return { ...p, departments: ALL_MOCK_DEPTS };
      }
      return p;
    });
    if (migrated) {
      writeCollection('mock_profiles', normalized);
    }
    return normalized;
  };

  const getTableRows = (table) => {
    switch (table) {
      case 'profiles':
        return getProfiles();
      case 'courses':
        return readCollection('mock_courses', DEFAULT_MOCK_COURSES);
      case 'modules':
        return readCollection('mock_modules', DEFAULT_MOCK_MODULES);
      case 'lessons':
        return readCollection('mock_lessons', DEFAULT_MOCK_LESSONS);
      case 'user_progress':
        return readCollection('mock_progress', []);
      case 'time_tracking_logs':
        return readCollection('mock_logs', []);
      default:
        return [];
    }
  };

  const saveTableRows = (table, rows) => {
    switch (table) {
      case 'profiles':
        writeCollection('mock_profiles', rows);
        break;
      case 'courses':
        writeCollection('mock_courses', rows);
        break;
      case 'modules':
        writeCollection('mock_modules', rows);
        break;
      case 'lessons':
        writeCollection('mock_lessons', rows);
        break;
      case 'user_progress':
        writeCollection('mock_progress', rows);
        break;
      case 'time_tracking_logs':
        writeCollection('mock_logs', rows);
        break;
      default:
        break;
    }
  };

  const getSessionUser = () => {
    if (!isBrowser) return null;
    const email = localStorage.getItem('mock_session');
    if (!email) return null;
    const profiles = getProfiles();
    return profiles.find(p => p.email === email) || null;
  };

  const applyFilters = (rows, filters) => {
    return rows.filter(row =>
      filters.every(({ type, col, val }) => {
        if (type === 'eq') return row[col] === val;
        if (type === 'in') return Array.isArray(val) && val.includes(row[col]);
        return true;
      })
    );
  };

  const makeResultPromise = (executor, mode = 'many') => {
    const run = async () => {
      await delay(50);
      const result = await executor();
      if (result.error) return result;

      const rows = Array.isArray(result.data) ? result.data : (result.data ? [result.data] : []);
      if (mode === 'single') {
        if (rows.length === 0) {
          return { data: null, error: { message: 'Row not found' } };
        }
        return { data: rows[0], error: null };
      }
      if (mode === 'maybeSingle') {
        return { data: rows[0] || null, error: null };
      }
      return { data: Array.isArray(result.data) ? result.data : result.data, error: null };
    };

    return {
      single: () => makeResultPromise(executor, 'single'),
      maybeSingle: () => makeResultPromise(executor, 'maybeSingle'),
      select: () => makeResultPromise(executor, mode),
      then: (resolve, reject) => run().then(resolve, reject),
      catch: (reject) => run().catch(reject)
    };
  };

  const createSelectBuilder = (table, filters = [], orderBy = null) => {
    const execute = async () => {
      let rows = applyFilters(getTableRows(table), filters);
      if (orderBy) {
        const { col, ascending = true } = orderBy;
        rows = [...rows].sort((a, b) => {
          if (a[col] === b[col]) return 0;
          if (a[col] == null) return 1;
          if (b[col] == null) return -1;
          return (a[col] > b[col] ? 1 : -1) * (ascending ? 1 : -1);
        });
      }
      return { data: rows, error: null };
    };

    return {
      eq: (col, val) => createSelectBuilder(table, [...filters, { type: 'eq', col, val }], orderBy),
      in: (col, val) => createSelectBuilder(table, [...filters, { type: 'in', col, val }], orderBy),
      order: (col, opts = {}) => createSelectBuilder(table, filters, { col, ascending: opts.ascending !== false }),
      single: () => makeResultPromise(execute, 'single'),
      maybeSingle: () => makeResultPromise(execute, 'maybeSingle'),
      then: (resolve, reject) => makeResultPromise(execute, 'many').then(resolve, reject),
      catch: (reject) => makeResultPromise(execute, 'many').catch(reject)
    };
  };

  const createMutationBuilder = (executor) => {
    return {
      select: () => ({
        single: () => makeResultPromise(executor, 'single'),
        maybeSingle: () => makeResultPromise(executor, 'maybeSingle'),
        then: (resolve, reject) => makeResultPromise(executor, 'many').then(resolve, reject),
        catch: (reject) => makeResultPromise(executor, 'many').catch(reject)
      }),
      single: () => makeResultPromise(executor, 'single'),
      maybeSingle: () => makeResultPromise(executor, 'maybeSingle'),
      then: (resolve, reject) => makeResultPromise(executor, 'many').then(resolve, reject),
      catch: (reject) => makeResultPromise(executor, 'many').catch(reject)
    };
  };

  const idPrefixForTable = (table) => {
    if (table === 'courses') return 'course-';
    if (table === 'modules') return 'mod-';
    if (table === 'lessons') return 'lesson-';
    if (table === 'profiles') return 'user-';
    return `${table}-`;
  };

  return {
    auth: {
      getSession: async () => {
        const user = getSessionUser();
        return { data: { session: user ? { user } : null }, error: null };
      },
      onAuthStateChange: (callback) => {
        if (isBrowser) {
          window.addEventListener('storage', () => {
            const user = getSessionUser();
            callback('SIGNED_IN', user ? { user } : null);
          });
        }
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      signInWithPassword: async ({ email }) => {
        await delay(200);
        const profiles = getProfiles();
        const found = profiles.find(p => p.email.toLowerCase() === email.toLowerCase());

        if (found) {
          if (isBrowser) {
            localStorage.setItem('mock_session', found.email);
          }
          return { data: { user: found, session: { user: found } }, error: null };
        }
        return { data: { user: null, session: null }, error: { message: 'Invalid email or password' } };
      },
      signUp: async ({ email, options }) => {
        await delay(200);
        const profiles = getProfiles();
        if (profiles.some(p => p.email.toLowerCase() === email.toLowerCase())) {
          return { data: null, error: { message: 'User already exists' } };
        }

        const newUser = {
          id: 'user-' + Math.random().toString(36).substr(2, 9),
          email,
          full_name: options?.data?.full_name || email.split('@')[0],
          role: options?.data?.role || 'user',
          departments: options?.data?.departments || ALL_MOCK_DEPTS,
          created_at: new Date().toISOString()
        };

        profiles.push(newUser);
        saveTableRows('profiles', profiles);
        if (isBrowser) {
          localStorage.setItem('mock_session', newUser.email);
        }
        return { data: { user: newUser }, error: null };
      },
      signOut: async () => {
        if (isBrowser) {
          localStorage.removeItem('mock_session');
        }
        return { error: null };
      }
    },
    rpc: async (fnName, params = {}) => {
      await delay(100);
      if (fnName === 'delete_user_by_admin') {
        const profiles = getProfiles().filter(p => p.id !== params.target_user_id);
        saveTableRows('profiles', profiles);
        return { data: null, error: null };
      }
      if (fnName === 'update_user_password_by_admin') {
        return { data: null, error: null };
      }
      return { data: null, error: { message: `Unknown RPC: ${fnName}` } };
    },
    from: (table) => {
      return {
        select: () => createSelectBuilder(table),
        insert: (data) => {
          const items = Array.isArray(data) ? data : [data];
          const execute = async () => {
            const rows = getTableRows(table);
            const prefix = idPrefixForTable(table);
            const inserted = items.map((item, i) => ({
              id: item.id || `${prefix}${Date.now()}-${i}`,
              created_at: item.created_at || new Date().toISOString(),
              ...item
            }));
            saveTableRows(table, [...rows, ...inserted]);
            return { data: inserted, error: null };
          };
          return createMutationBuilder(execute);
        },
        upsert: (data, options = {}) => {
          const items = Array.isArray(data) ? data : [data];
          const conflictCols = (options?.onConflict || '')
            .split(',')
            .map(s => s.trim())
            .filter(Boolean);

          const execute = async () => {
            const rows = getTableRows(table);
            const upserted = [];

            items.forEach(item => {
              const idx = rows.findIndex(existing => {
                if (conflictCols.length > 0) {
                  return conflictCols.every(c => existing[c] === item[c]);
                }
                if (table === 'time_tracking_logs' || table === 'user_progress') {
                  return existing.user_id === item.user_id && existing.lesson_id === item.lesson_id;
                }
                return item.id && existing.id === item.id;
              });

              const enriched = table === 'time_tracking_logs'
                ? { ...item, last_tracked_at: item.last_tracked_at || new Date().toISOString() }
                : item;

              if (idx > -1) {
                rows[idx] = { ...rows[idx], ...enriched };
                upserted.push(rows[idx]);
              } else {
                rows.push(enriched);
                upserted.push(enriched);
              }
            });

            saveTableRows(table, rows);
            return { data: upserted, error: null };
          };

          return createMutationBuilder(execute);
        },
        update: (data) => {
          const createUpdateBuilder = (filters = []) => {
            const execute = async () => {
              const rows = getTableRows(table);
              const updated = [];
              const nextRows = rows.map(row => {
                const matches = applyFilters([row], filters).length > 0;
                if (!matches) return row;
                const merged = { ...row, ...data };
                updated.push(merged);
                return merged;
              });
              saveTableRows(table, nextRows);
              return { data: updated, error: null };
            };

            return {
              eq: (col, val) => createUpdateBuilder([...filters, { type: 'eq', col, val }]),
              in: (col, val) => createUpdateBuilder([...filters, { type: 'in', col, val }]),
              ...createMutationBuilder(execute)
            };
          };
          return createUpdateBuilder();
        },
        delete: () => {
          const createDeleteBuilder = (filters = []) => {
            const execute = async () => {
              const rows = getTableRows(table);
              const deleted = applyFilters(rows, filters);
              const deletedIds = new Set(deleted.map(r => r.id));
              const remaining = rows.filter(r => !deletedIds.has(r.id));
              saveTableRows(table, remaining);

              // Cascade deletes for courses -> modules -> lessons
              if (table === 'courses' && deletedIds.size > 0) {
                const modules = getTableRows('modules');
                const deletedModIds = new Set(
                  modules.filter(m => deletedIds.has(m.course_id)).map(m => m.id)
                );
                saveTableRows('modules', modules.filter(m => !deletedModIds.has(m.id)));

                if (deletedModIds.size > 0) {
                  const lessons = getTableRows('lessons');
                  saveTableRows('lessons', lessons.filter(l => !deletedModIds.has(l.module_id)));
                }
              } else if (table === 'modules' && deletedIds.size > 0) {
                const lessons = getTableRows('lessons');
                saveTableRows('lessons', lessons.filter(l => !deletedIds.has(l.module_id)));
              }

              return { data: deleted, error: null };
            };

            return {
              eq: (col, val) => createDeleteBuilder([...filters, { type: 'eq', col, val }]),
              in: (col, val) => createDeleteBuilder([...filters, { type: 'in', col, val }]),
              ...createMutationBuilder(execute)
            };
          };
          return createDeleteBuilder();
        }
      };
    }
  };
};

export const supabase = (supabaseUrl && supabaseAnonKey)
  ? createClient(supabaseUrl, supabaseAnonKey)
  : createMockSupabase();
