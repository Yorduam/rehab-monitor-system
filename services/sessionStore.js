import { Op } from '@sequelize/core';
import { UserSession } from '../models/index.js';

export const SESSION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

const plain = (row) => (row ? row.get({ plain: true }) : null);

export const sequelizeSessions = {
  create: async (data) => {
    await UserSession.create(data);
  },
  find: async (id) => plain(await UserSession.findByPk(id)),
  touch: async (id, at) => {
    await UserSession.update({ lastSeenAt: at }, { where: { id, revokedAt: null } });
  },
  revoke: async (id, reason, at) => {
    await UserSession.update({ revokedAt: at, revokeReason: reason }, { where: { id, revokedAt: null } });
  },
  revokeUser: async (userId, reason, at, exceptId = null) => {
    const where = { userId, revokedAt: null };
    if (exceptId) where.id = { [Op.ne]: exceptId };
    await UserSession.update({ revokedAt: at, revokeReason: reason }, { where });
  },
  cleanup: async (at) => UserSession.destroy({
    where: { expiresAt: { [Op.lt]: new Date(at.getTime() - SESSION_RETENTION_MS) } }
  })
};

export function startSessionCleanup({ sessions = sequelizeSessions, logger, intervalMs = CLEANUP_INTERVAL_MS } = {}) {
  const tick = async () => {
    try {
      const removed = await sessions.cleanup(new Date());
      if (removed) logger?.info({ removed }, 'сессии: удалены старые записи');
    } catch (err) {
      logger?.error({ err }, 'сессии: очистка не удалась');
    }
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  setTimeout(tick, 10000).unref();
  return () => clearInterval(timer);
}
