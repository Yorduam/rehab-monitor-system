import { useSessionStore } from '../../services/session.js';

export function createMemorySessions() {
  const rows = new Map();
  const store = {
    rows,
    create: async (data) => {
      rows.set(data.id, { revokedAt: null, revokeReason: null, ...structuredClone(data) });
    },
    find: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    touch: async (id, at) => {
      const row = rows.get(id);
      if (row && !row.revokedAt) row.lastSeenAt = at;
    },
    revoke: async (id, reason, at) => {
      const row = rows.get(id);
      if (row && !row.revokedAt) Object.assign(row, { revokedAt: at, revokeReason: reason });
    },
    revokeUser: async (userId, reason, at, exceptId = null) => {
      for (const row of rows.values()) {
        if (row.userId === userId && !row.revokedAt && row.id !== exceptId) {
          Object.assign(row, { revokedAt: at, revokeReason: reason });
        }
      }
    },
    cleanup: async () => 0,
    active: (userId) => [...rows.values()].filter((r) => r.userId === userId && !r.revokedAt)
  };
  return store;
}

export function installMemorySessions() {
  const store = createMemorySessions();
  useSessionStore(store);
  return store;
}
