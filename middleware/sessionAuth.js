import { sessionCookieName, verifySessionToken, checkSession, sessionLost, isUserActive } from '../services/session.js';

export const makeAuthMiddleware = (findUser, {
  requiresSecondFactor = async () => false,
  now = () => new Date()
} = {}) => async (req, res, next) => {
  const token = req.cookies?.[sessionCookieName()];
  if (!token) {
    return res.status(401).json({ message: 'Вы не вошли в систему' });
  }
  try {
    const decoded = verifySessionToken(token);
    if (!decoded) return sessionLost(res, 'invalid');
    const state = await checkSession(decoded, { active: isUserActive(req), now: now() });
    if (!state.ok) {
      req.log?.info({ userId: decoded.id, reason: state.reason }, 'сессия отклонена');
      return sessionLost(res, state.reason);
    }
    const user = await findUser(decoded.id);
    if (!user) {
      return res.status(401).json({ message: 'Учётная запись не найдена' });
    }
    if (decoded.mfa !== true && (user.twoFactorEnabled || await requiresSecondFactor(user))) {
      return res.status(401).json({ code: 'MFA_REQUIRED', message: 'Войдите заново с ключом электронной подписи' });
    }
    req.user = user;
    req.sessionId = state.sid;
    req.sessionState = state;
    next();
  } catch (err) {
    next(err);
  }
};
