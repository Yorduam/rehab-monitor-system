import express from 'express';
import { Op } from '@sequelize/core';
import { authMiddleware, roleMiddleware } from '../middleware/auth.js';
import { logError } from '../middleware/errorHandler.js';
import {
  sequelize,
  ScheduleEvent,
  DiagnosticAssignment,
  DiagnosticSession,
  DiagnosticConclusion,
  User,
  Recipient,
  Direction
} from '../models/index.js';
import { getRecipientReadiness, findRecipientSlotConflict } from '../services/recipientReadiness.js';
import { buildMkfProtocol, protocolFileName } from '../services/mkfProtocol.js';
import { ageAt } from '../src/utils/consentRules.js';
import {
  KIND_LABELS, KIND_TITLES, categoriesFor, isMkfResults, sanitizeMkfResults, completionErrors,
  blockProgress, ageGroupOf, ageGroupLabel, buildEvaluation, mergeScores, profileLabel
} from '../src/utils/mkf.js';

const router = express.Router();

const RECIPIENT_ATTRS = ['id', 'firstName', 'lastName', 'middleName', 'photo', 'diagnosis', 'birthDate'];
const SPECIALIST_ATTRS = ['id', 'firstName', 'lastName', 'email', 'phone', 'cabinet', 'directionId'];
const DIRECTION_ATTRS = ['id', 'name', 'profileKey'];

const eventIncludes = [
  { model: Recipient, as: 'recipient', attributes: RECIPIENT_ATTRS },
  { model: Direction, as: 'direction', attributes: DIRECTION_ATTRS },
  { model: User, as: 'specialist', attributes: SPECIALIST_ATTRS },
  {
    model: DiagnosticAssignment,
    as: 'assignment',
    attributes: ['id', 'sessionId', 'blockStatus', 'results', 'comment', 'completedAt']
  }
];

const assignmentIncludes = [
  { model: Recipient, as: 'recipient', attributes: RECIPIENT_ATTRS },
  { model: Direction, as: 'direction', attributes: DIRECTION_ATTRS },
  { model: User, as: 'specialist', attributes: SPECIALIST_ATTRS }
];

function toMinutes(t) {
  if (!t) return NaN;
  const [h, m] = String(t).split(':');
  return parseInt(h, 10) * 60 + parseInt(m, 10);
}

function normTime(t) {
  if (!t) return null;
  const parts = String(t).split(':');
  const h = String(parts[0] ?? '00').padStart(2, '0');
  const m = String(parts[1] ?? '00').padStart(2, '0');
  const s = String(parts[2] ?? '00').padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function intervalsOverlap(aStart, aEnd, bStart, bEnd) {
  return toMinutes(aStart) < toMinutes(bEnd) && toMinutes(bStart) < toMinutes(aEnd);
}

function hhmm(t) {
  return t ? String(t).slice(0, 5) : '';
}

const MIN_RESERVATION_MINUTES = 15;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function parseReservation(body) {
  const rawFrom = String(body?.reservedFrom ?? '').trim();
  const rawTo = String(body?.reservedTo ?? '').trim();
  if (!rawFrom && !rawTo) return { from: null, to: null };
  if (!rawFrom || !rawTo) {
    return { error: 'Для брони укажите и начало, и окончание приёма' };
  }
  if (!TIME_RE.test(rawFrom) || !TIME_RE.test(rawTo)) {
    return { error: 'Время брони указано неверно' };
  }
  const from = normTime(rawFrom);
  const to = normTime(rawTo);
  if (toMinutes(to) - toMinutes(from) < MIN_RESERVATION_MINUTES) {
    return { error: `Окно брони должно длиться не меньше ${MIN_RESERVATION_MINUTES} минут` };
  }
  return { from, to };
}

async function findConflict(specialistUserId, date, startTime, endTime, excludeEventId = null) {
  const where = {
    specialistUserId,
    date,
    status: { [Op.ne]: 'cancelled' }
  };
  if (excludeEventId) where.id = { [Op.ne]: excludeEventId };
  const sameDay = await ScheduleEvent.findAll({ where });
  return sameDay.find(ev => intervalsOverlap(startTime, endTime, ev.startTime, ev.endTime)) || null;
}

function isCoordinator(user) {
  return user.role === 'admin' || user.role === 'employee';
}

function hasSharedAccess(user) {
  return user.canFillForOthers === true;
}

function ownsAssignment(user, assignment) {
  return user.role === 'admin' || hasSharedAccess(user) || assignment.specialistUserId === user.id;
}

function canSeeAllResults(user) {
  return isCoordinator(user) || hasSharedAccess(user) || user.canViewAllResults === true;
}

function canIssueConclusion(user) {
  return user.role === 'admin' || user.canConclude === true;
}


const VERDICTS = ['recommended', 'trial', 'rejected'];

const OBSERVATION_KINDS = ['interim', 'final'];

const OBSERVATION_COOLDOWN_DAYS = 30;

const date10 = (v) => String(v ?? '').slice(0, 10);
const sessionKindOf = (s) => s?.kind || 'primary';

const primaryIncludes = [{
  model: DiagnosticAssignment,
  as: 'assignments',
  include: [
    { model: Direction, as: 'direction', attributes: DIRECTION_ATTRS },
    { model: User, as: 'specialist', attributes: SPECIALIST_ATTRS }
  ]
}];

async function completedPrimaries(recipientIds) {
  const ids = [...new Set(recipientIds.filter(Boolean))];
  const map = new Map();
  if (!ids.length) return map;
  const rows = await DiagnosticSession.findAll({
    where: { recipientId: { [Op.in]: ids }, kind: 'primary', status: 'completed' },
    include: primaryIncludes,
    order: [['date', 'ASC'], ['id', 'ASC']]
  });
  for (const s of rows) {
    if (!map.has(s.recipientId)) map.set(s.recipientId, []);
    map.get(s.recipientId).push(s);
  }
  return map;
}

function baselineOf(primary) {
  if (!primary) return null;
  const profiles = {};
  let ageGroup = null;
  for (const a of primary.assignments || []) {
    const pk = a.direction?.profileKey;
    if (!pk || a.blockStatus !== 'completed' || !isMkfResults(a.results)) continue;
    ageGroup = ageGroup || a.results.ageGroup || null;
    const prev = profiles[pk];
    const name = a.specialist?.fullName || '';
    profiles[pk] = {
      scores: mergeScores([prev ? { format: a.results.format, scores: prev.scores } : null, a.results]),
      goals: [...(prev?.goals || []), ...(a.results.goals || [])],
      plannedSessions: (prev?.plannedSessions || 0) + (Number.isInteger(a.results.plannedSessions) ? a.results.plannedSessions : 0),
      specialists: [...(prev?.specialists || []), name].filter(Boolean),
      results: [...(prev?.results || []), a.results]
    };
  }
  if (!Object.keys(profiles).length) return null;
  return { sessionId: primary.id, date: date10(primary.date), ageGroup, profiles };
}

function contextFor(session, primariesByRecipient) {
  const birth = session.recipient?.birthDate || null;
  const age = birth ? ageAt(birth, date10(session.date)) : null;
  if (sessionKindOf(session) === 'primary') {
    return { age, ageGroup: ageGroupOf(age), baseline: null, primary: null };
  }
  const list = primariesByRecipient.get(session.recipientId) || [];
  const primary = [...list].reverse().find((p) => p.id !== session.id && date10(p.date) <= date10(session.date)) || null;
  const baseline = baselineOf(primary);
  return { age, ageGroup: baseline?.ageGroup || ageGroupOf(age), baseline, primary };
}

const isObservation = (kind) => OBSERVATION_KINDS.includes(kind);

function addDaysIso(value, days) {
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ruDate(value) {
  const m = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}

const STAGE_BY_PROFILE = {
  psy: 'psy',
  log: 'psy',
  afk: 'afk',
  izo: 'soc',
  theatre: 'soc',
  vocal: 'soc',
  instrument: 'soc'
};

const REQUIRED_STAGES = [
  { key: 'psy', title: '01 Психолог + логопед' },
  { key: 'afk', title: '02 АФК' },
  { key: 'soc', title: '03 Творческая диагностика' }
];

function missingStages(assignments) {
  const byStage = new Map();
  for (const a of assignments || []) {
    const stage = STAGE_BY_PROFILE[a.direction?.profileKey || ''];
    if (!stage) continue;
    if (!byStage.has(stage)) byStage.set(stage, []);
    byStage.get(stage).push(a);
  }
  return REQUIRED_STAGES.filter((s) => {
    const blocks = byStage.get(s.key) || [];
    if (!blocks.length) return true;
    return !blocks.every((a) => a.blockStatus === 'completed');
  });
}

const today = () => new Date().toISOString().slice(0, 10);

function serializeBlock(a, viewer, ctx = null) {
  const mine = a.specialistUserId === viewer.id;
  const visible = mine || canSeeAllResults(viewer);
  const profileKey = a.direction?.profileKey || null;
  const mkf = !a.results || isMkfResults(a.results);
  return {
    format: mkf ? 'mkf' : 'legacy',
    progress: mkf && profileKey ? blockProgress(profileKey, a.results, ctx?.ageGroup ?? a.results?.ageGroup ?? null) : null,
    id: a.id,
    diagnosticSessionId: a.diagnosticSessionId,
    directionId: a.directionId,
    direction: a.direction || null,
    specialistUserId: a.specialistUserId,
    specialistName: a.specialist?.fullName || '',
    cabinet: a.specialist?.cabinet || null,
    profileKey: a.direction?.profileKey || null,
    blockStatus: a.blockStatus,
    date: a.date,
    startTime: a.startTime,
    endTime: a.endTime,
    completedAt: a.completedAt,
    isMine: mine,
    canEdit: mine || viewer.role === 'admin' || hasSharedAccess(viewer),
    results: visible ? (a.results || null) : null,
    comment: visible ? (a.comment || null) : null,
    resultsHidden: !visible
  };
}

router.get('/specialists', authMiddleware, async (req, res) => {
  try {
    const teachers = await User.findAll({
      where: { role: 'teacher' },
      attributes: SPECIALIST_ATTRS,
      include: [{ model: Direction, as: 'direction', attributes: DIRECTION_ATTRS }],
      order: [['lastName', 'ASC'], ['firstName', 'ASC']]
    });
    res.json(teachers);
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.get('/events', authMiddleware, async (req, res) => {
  try {
    const { from, to, type } = req.query;
    const where = {};

    const badDate = [from, to].some((v) => v !== undefined && !(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)));
    if (badDate) return res.status(400).json({ message: 'Даты периода задаются в формате ГГГГ-ММ-ДД' });
    if (type !== undefined && !(typeof type === 'string' && /^[a-z_]{1,20}$/.test(type))) {
      return res.status(400).json({ message: 'Некорректный тип события' });
    }

    if (req.user.role === 'teacher') {
      where.specialistUserId = req.user.id;
    } else if (req.query.specialistUserId) {
      const sid = parseInt(req.query.specialistUserId, 10);
      if (!Number.isInteger(sid)) {
        return res.status(400).json({ message: 'Некорректный идентификатор специалиста' });
      }
      where.specialistUserId = sid;
    }

    if (from && to) where.date = { [Op.between]: [from, to] };
    else if (from) where.date = { [Op.gte]: from };
    else if (to) where.date = { [Op.lte]: to };

    if (type) where.type = type;
    where.status = { [Op.ne]: 'cancelled' };

    const events = await ScheduleEvent.findAll({
      where,
      include: eventIncludes,
      order: [['date', 'ASC'], ['startTime', 'ASC']]
    });
    res.json(events);
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/events', authMiddleware, roleMiddleware('admin', 'employee', 'teacher'), async (req, res) => {
  try {
    let { specialistUserId, recipientId, directionId, title, date, startTime, endTime } = req.body;
    if (req.user.role === 'teacher') specialistUserId = req.user.id;
    if (!specialistUserId || !date || !startTime || !endTime) {
      return res.status(400).json({ message: 'Укажите специалиста, дату и время' });
    }
    startTime = normTime(startTime);
    endTime = normTime(endTime);
    if (toMinutes(endTime) <= toMinutes(startTime)) {
      return res.status(400).json({ message: 'Время окончания должно быть позже начала' });
    }

    const conflict = await findConflict(specialistUserId, date, startTime, endTime);
    if (conflict) {
      return res.status(409).json({
        message: `Слот занят: уже есть событие ${conflict.startTime}–${conflict.endTime}`
      });
    }

    const event = await ScheduleEvent.create({
      specialistUserId,
      recipientId: recipientId || null,
      directionId: directionId || null,
      assignmentId: null,
      type: 'lesson',
      title: title || 'Занятие',
      date,
      startTime,
      endTime,
      status: 'scheduled',
      createdBy: req.user.id
    });
    const full = await ScheduleEvent.findByPk(event.id, { include: eventIncludes });
    res.status(201).json(full);
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.patch('/events/:id', authMiddleware, roleMiddleware('admin', 'employee', 'teacher'), async (req, res) => {
  try {
    const event = await ScheduleEvent.findByPk(req.params.id);
    if (!event) return res.status(404).json({ message: 'Событие не найдено' });
    if (req.user.role === 'teacher' && event.specialistUserId !== req.user.id) {
      return res.status(403).json({ message: 'Можно отмечать только свои занятия' });
    }

    const allowed = ['scheduled', 'completed'];
    const status = String(req.body?.status ?? '');
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: 'Недопустимый статус занятия' });
    }
    if (event.status === 'cancelled') {
      return res.status(409).json({ message: 'Событие отменено, отметить его нельзя' });
    }

    await event.update({ status });
    const full = await ScheduleEvent.findByPk(event.id, { include: eventIncludes });
    res.json(full);
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.delete('/events/:id', authMiddleware, roleMiddleware('admin', 'employee', 'teacher'), async (req, res) => {
  try {
    const event = await ScheduleEvent.findByPk(req.params.id);
    if (!event) return res.status(404).json({ message: 'Событие не найдено' });
    if (req.user.role === 'teacher' && event.specialistUserId !== req.user.id) {
      return res.status(403).json({ message: 'Доступ запрещён' });
    }
    const assignmentId = event.assignmentId;
    await event.destroy();
    if (assignmentId) {
      await DiagnosticAssignment.destroy({ where: { id: assignmentId } });
    }
    res.json({ message: 'Событие удалено' });
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.get('/assignments/readiness/:recipientId', authMiddleware, roleMiddleware('admin', 'employee', 'teacher'), async (req, res) => {
  try {
    const readiness = await getRecipientReadiness(req.params.recipientId);
    if (!readiness) return res.status(404).json({ message: 'Реабилитант не найден' });
    res.json(readiness);
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

const sessionIncludes = [
  { model: Recipient, as: 'recipient', attributes: RECIPIENT_ATTRS },
  { model: User, as: 'author', attributes: SPECIALIST_ATTRS },
  {
    model: DiagnosticAssignment,
    as: 'assignments',
    include: [
      { model: Direction, as: 'direction', attributes: DIRECTION_ATTRS },
      { model: User, as: 'specialist', attributes: SPECIALIST_ATTRS }
    ]
  },
  {
    model: DiagnosticConclusion,
    as: 'conclusion',
    include: [{ model: User, as: 'author', attributes: SPECIALIST_ATTRS }]
  }
];

function loadSession(id) {
  return DiagnosticSession.findByPk(id, { include: sessionIncludes });
}

async function viewsOf(sessions, viewer) {
  const list = sessions.filter(Boolean);
  const primaries = await completedPrimaries(
    list.filter((s) => sessionKindOf(s) !== 'primary').map((s) => s.recipientId)
  );
  return list.map((s) => serializeSession(s, viewer, contextFor(s, primaries)));
}

const viewOf = async (session, viewer) => (await viewsOf([session], viewer))[0] || null;
const viewById = async (id, viewer) => viewOf(await loadSession(id), viewer);

function visibleBaseline(baseline, viewer, blocks) {
  if (!baseline) return null;
  const all = canSeeAllResults(viewer);
  const own = new Set(blocks.filter((b) => b.isMine || b.canEdit).map((b) => b.profileKey));
  const profiles = {};
  for (const [pk, p] of Object.entries(baseline.profiles)) {
    if (!all && !own.has(pk)) continue;
    profiles[pk] = { scores: p.scores, goals: p.goals, plannedSessions: p.plannedSessions, specialists: p.specialists };
  }
  return { sessionId: baseline.sessionId, date: baseline.date, ageGroup: baseline.ageGroup, profiles };
}

function serializeSession(s, viewer, ctx = null) {
  const blocks = (s.assignments || [])
    .slice()
    .sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')))
    .map((a) => serializeBlock(a, viewer, ctx));
  const completed = blocks.filter((b) => b.blockStatus === 'completed').length;
  const observation = isObservation(s.kind);
  const missing = observation ? [] : missingStages(s.assignments || []);
  const kind = sessionKindOf(s);
  return {
    id: s.id,
    recipientId: s.recipientId,
    recipient: s.recipient || null,
    kind,
    kindLabel: KIND_LABELS[kind] || KIND_LABELS.primary,
    kindTitle: KIND_TITLES[kind] || KIND_TITLES.primary,
    age: ctx?.age ?? null,
    ageGroup: ctx?.ageGroup ?? null,
    ageGroupLabel: ctx?.ageGroup ? ageGroupLabel(ctx.ageGroup) : '',
    baseline: visibleBaseline(ctx?.baseline, viewer, blocks),
    hasBaseline: !!ctx?.baseline,
    canDownloadProtocol: canSeeAllResults(viewer) || canIssueConclusion(viewer),
    observation,
    date: s.date,
    reservedFrom: s.reservedFrom || null,
    reservedTo: s.reservedTo || null,
    status: s.status,
    note: s.note || null,
    createdBy: s.createdBy,
    authorName: s.author?.fullName || '',
    createdAt: s.createdAt,
    closedAt: s.closedAt,
    blocks,
    total: blocks.length,
    completed,
    fullyCompleted: blocks.length > 0 && completed === blocks.length,
    missingStages: missing,
    readyForConclusion: blocks.length > 0 && completed === blocks.length && missing.length === 0,
    mine: blocks.filter((b) => b.isMine).map((b) => b.id),
    canViewAll: canSeeAllResults(viewer),
    canConclude: canIssueConclusion(viewer),
    conclusion: s.conclusion
      ? {
          id: s.conclusion.id,
          verdict: s.conclusion.verdict || null,
          summary: s.conclusion.summary,
          recommendations: s.conclusion.recommendations,
          evaluation: s.conclusion.evaluation || null,
          authorId: s.conclusion.authorId,
          authorName: s.conclusion.author?.fullName || '',
          issuedAt: s.conclusion.issuedAt
        }
      : null
  };
}

router.post('/sessions', authMiddleware, roleMiddleware('admin', 'employee'), async (req, res) => {
  try {
    const { recipientId, date, note } = req.body;
    if (!recipientId || !date) {
      return res.status(400).json({ message: 'Укажите реабилитанта и дату диагностики' });
    }
    if (String(date) < today()) {
      return res.status(400).json({ message: 'Дата диагностики не может быть в прошлом' });
    }

    const reservation = parseReservation(req.body);
    if (reservation.error) {
      return res.status(400).json({ message: reservation.error, field: 'reservedFrom' });
    }

    const active = await DiagnosticSession.findOne({
      where: { recipientId, status: { [Op.in]: ['open', 'in_progress'] } }
    });
    if (active) {
      return res.status(409).json({
        message: `У реабилитанта уже идёт ${(KIND_LABELS[active.kind] || KIND_LABELS.primary).toLowerCase()} ` +
                 `диагностика от ${ruDate(active.date)}`,
        sessionId: active.id,
        date: String(active.date).slice(0, 10)
      });
    }

    const readiness = await getRecipientReadiness(recipientId);
    if (!readiness) return res.status(404).json({ message: 'Реабилитант не найден' });

    const force = req.body.force === true && req.user.role === 'admin';
    if (readiness.errors.length) {
      return res.status(422).json({
        message: 'Нельзя назначить диагностику: сначала устраните препятствия',
        blockers: readiness.errors,
        readiness
      });
    }
    if (!force && readiness.warnings.length) {
      return res.status(422).json({
        message: 'Есть предупреждения — подтвердите назначение',
        blockers: readiness.warnings,
        confirmable: req.user.role === 'admin',
        readiness
      });
    }

    if (reservation.from) {
      const busy = await findRecipientSlotConflict(recipientId, date, reservation.from, reservation.to);
      if (busy) {
        const who = busy.specialist?.fullName || '';
        return res.status(409).json({
          message: `Окно ${hhmm(reservation.from)}–${hhmm(reservation.to)} занято: реабилитант уже занят ` +
                   `${hhmm(busy.startTime)}–${hhmm(busy.endTime)}${who ? ' (' + who + ')' : ''}`,
          field: 'reservedFrom'
        });
      }
    }

    const created = await DiagnosticSession.create({
      recipientId,
      kind: 'primary',
      date,
      reservedFrom: reservation.from,
      reservedTo: reservation.to,
      status: 'open',
      note: note?.trim() || null,
      createdBy: req.user.id
    });

    res.status(201).json(await viewById(created.id, req.user));
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/sessions/observation', authMiddleware, roleMiddleware('teacher'), async (req, res) => {
  const t = await sequelize.startUnmanagedTransaction();
  try {
    const recipientId = parseInt(req.body?.recipientId, 10);
    const kind = String(req.body?.kind || 'interim');
    if (!recipientId) {
      await t.rollback();
      return res.status(400).json({ message: 'Укажите реабилитанта' });
    }
    if (!isObservation(kind)) {
      await t.rollback();
      return res.status(400).json({ message: 'Самостоятельно можно начать только промежуточную или повторную (контрольную) диагностику' });
    }

    const specialist = await User.findByPk(req.user.id);
    if (!specialist?.directionId) {
      await t.rollback();
      return res.status(400).json({
        message: 'У вас не указана профессиональная ориентированность — начать диагностику нельзя. Обратитесь к администратору.'
      });
    }

    const recipient = await Recipient.findByPk(recipientId);
    if (!recipient) {
      await t.rollback();
      return res.status(404).json({ message: 'Реабилитант не найден' });
    }

    const sessions = await DiagnosticSession.findAll({
      where: { recipientId },
      order: [['date', 'ASC'], ['id', 'ASC']]
    });

    const active = sessions.find((s) => s.status === 'open' || s.status === 'in_progress');
    if (active) {
      await t.rollback();
      return res.status(409).json({
        message: `У реабилитанта уже идёт ${(KIND_LABELS[active.kind] || KIND_LABELS.primary).toLowerCase()} ` +
                 `диагностика от ${ruDate(active.date)} — присоединитесь к ней вместо новой`,
        sessionId: active.id
      });
    }

    if (!sessions.some((s) => s.kind === 'primary' && s.status === 'completed')) {
      await t.rollback();
      return res.status(422).json({
        message: 'Сначала должна быть проведена первичная диагностика с заключением'
      });
    }

    if (kind === 'final') {
      const ctx = contextFor(
        { recipientId, kind, date: today(), recipient },
        await completedPrimaries([recipientId])
      );
      if (!ctx.baseline) {
        await t.rollback();
        return res.status(422).json({
          message: 'Первичная диагностика проведена в прежнем формате, не по МКФ, — повторную сравнивать не с чем. ' +
                   'Сначала проведите первичную диагностику по МКФ.'
        });
      }
    }

    const previous = sessions.filter((s) => isObservation(s.kind) && s.status !== 'cancelled').pop() || null;
    const start = today();
    if (previous) {
      const nextAllowed = addDaysIso(previous.date, OBSERVATION_COOLDOWN_DAYS);
      if (start < nextAllowed) {
        await t.rollback();
        return res.status(409).json({
          message: `Диагностика по наблюдению проводится не чаще раза в месяц. Предыдущая — ` +
                   `${ruDate(previous.date)}, следующую можно начать с ${ruDate(nextAllowed)}.`,
          nextAllowedAt: nextAllowed,
          previousAt: String(previous.date).slice(0, 10)
        });
      }
    }

    const session = await DiagnosticSession.create({
      recipientId,
      kind,
      date: start,
      status: 'in_progress',
      note: String(req.body?.note || '').trim() || null,
      createdBy: req.user.id
    }, { transaction: t });

    await DiagnosticAssignment.create({
      sessionId: `S-${recipientId}-${start}`,
      diagnosticSessionId: session.id,
      recipientId,
      directionId: specialist.directionId,
      specialistUserId: req.user.id,
      date: start,
      startTime: null,
      endTime: null,
      blockStatus: 'assigned',
      results: null,
      comment: null,
      createdBy: req.user.id
    }, { transaction: t });

    await t.commit();
    res.status(201).json(await viewById(session.id, req.user));
  } catch (err) {
    await t.rollback();
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.get('/sessions', authMiddleware, roleMiddleware('admin', 'employee', 'teacher'), async (req, res) => {
  try {
    const { from, to, status, recipientId } = req.query;
    const where = {};
    if (from && to) where.date = { [Op.between]: [from, to] };
    else if (from) where.date = { [Op.gte]: from };
    else if (to) where.date = { [Op.lte]: to };
    if (status) where.status = status;
    if (recipientId) {
      const rid = parseInt(recipientId, 10);
      if (!Number.isInteger(rid)) {
        return res.status(400).json({ message: 'Некорректный идентификатор реабилитанта' });
      }
      where.recipientId = rid;
    }

    if (req.user.role === 'teacher' && !recipientId && !hasSharedAccess(req.user)) {
      const mine = await DiagnosticAssignment.findAll({
        where: { specialistUserId: req.user.id, diagnosticSessionId: { [Op.ne]: null } },
        attributes: ['diagnosticSessionId']
      });
      const ids = [...new Set(mine.map((a) => a.diagnosticSessionId))];
      const visible = [{
        kind: { [Op.in]: OBSERVATION_KINDS },
        status: { [Op.in]: ['open', 'in_progress'] }
      }];
      if (ids.length) visible.push({ id: { [Op.in]: ids } });
      where[Op.and] = [{ [Op.or]: visible }];
    }

    const rows = await DiagnosticSession.findAll({
      where,
      include: sessionIncludes,
      order: [['date', 'DESC'], ['id', 'DESC']]
    });
    res.json(await viewsOf(rows, req.user));
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.get('/pool', authMiddleware, roleMiddleware('admin', 'employee', 'teacher'), async (req, res) => {
  try {
    const from = req.query.from || today();
    const to = req.query.to || null;
    const where = {
      status: { [Op.in]: ['open', 'in_progress'] },
      [Op.or]: [
        { kind: { [Op.in]: OBSERVATION_KINDS } },
        { date: to ? { [Op.between]: [from, to] } : { [Op.gte]: from } }
      ]
    };

    const rows = await DiagnosticSession.findAll({
      where,
      include: sessionIncludes,
      order: [['date', 'ASC'], ['id', 'ASC']]
    });

    const list = (await viewsOf(rows, req.user)).map((view) => {
      view.claimedByMe = view.blocks.some((b) => b.specialistUserId === req.user.id);
      return view;
    });
    res.json(list);
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.get('/sessions/:id', authMiddleware, roleMiddleware('admin', 'employee', 'teacher'), async (req, res) => {
  try {
    const s = await loadSession(req.params.id);
    if (!s) return res.status(404).json({ message: 'Заявка не найдена' });
    res.json(await viewOf(s, req.user));
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/sessions/:id/claim', authMiddleware, roleMiddleware('teacher'), async (req, res) => {
  const t = await sequelize.startUnmanagedTransaction();
  try {
    let { startTime, endTime } = req.body;

    const specialist = await User.findByPk(req.user.id);
    if (!specialist) {
      await t.rollback();
      return res.status(400).json({ message: 'Специалист не найден' });
    }
    if (!specialist.directionId) {
      await t.rollback();
      return res.status(400).json({
        message: 'У специалиста не указан профиль (направление). Обратитесь к администратору.'
      });
    }

    const session = await DiagnosticSession.findByPk(req.params.id);
    if (!session) {
      await t.rollback();
      return res.status(404).json({ message: 'Заявка не найдена' });
    }
    if (session.status === 'cancelled') {
      await t.rollback();
      return res.status(409).json({ message: 'Заявка отменена' });
    }
    if (session.status === 'completed') {
      await t.rollback();
      return res.status(409).json({ message: 'По заявке уже выдано заключение' });
    }
    if (isObservation(session.kind)) {
      await t.rollback();
      return res.status(409).json({
        message: 'Диагностика по наблюдению идёт без приёма по времени — к ней нужно присоединиться'
      });
    }

    const already = await DiagnosticAssignment.findOne({
      where: { diagnosticSessionId: session.id, specialistUserId: req.user.id }
    });
    if (already) {
      await t.rollback();
      return res.status(409).json({ message: 'Вы уже взяли этого реабилитанта на диагностику' });
    }

    startTime = normTime(startTime);
    endTime = normTime(endTime);
    if (!startTime || !endTime) {
      await t.rollback();
      return res.status(400).json({ message: 'Укажите время начала и окончания' });
    }
    if (toMinutes(endTime) <= toMinutes(startTime)) {
      await t.rollback();
      return res.status(400).json({ message: 'Время окончания должно быть позже начала' });
    }

    if (session.reservedFrom && session.reservedTo) {
      const insideReservation =
        toMinutes(startTime) >= toMinutes(session.reservedFrom) &&
        toMinutes(endTime) <= toMinutes(session.reservedTo);
      if (!insideReservation) {
        await t.rollback();
        return res.status(409).json({
          message: `Приём забронирован на ${hhmm(session.reservedFrom)}–${hhmm(session.reservedTo)} — ` +
                   'выберите время внутри брони',
          reservedFrom: session.reservedFrom,
          reservedTo: session.reservedTo
        });
      }
    }

    const conflict = await findConflict(req.user.id, session.date, startTime, endTime);
    if (conflict) {
      await t.rollback();
      return res.status(409).json({
        message: `Ваш слот занят: уже есть событие ${conflict.startTime}–${conflict.endTime}`
      });
    }
    const ownConflict = await findRecipientSlotConflict(session.recipientId, session.date, startTime, endTime);
    if (ownConflict) {
      await t.rollback();
      const who = ownConflict.specialist?.fullName || '';
      return res.status(409).json({
        message: `Реабилитант занят ${ownConflict.startTime}–${ownConflict.endTime}${who ? ' (' + who + ')' : ''}`
      });
    }

    const assignment = await DiagnosticAssignment.create({
      sessionId: `S-${session.recipientId}-${session.date}`,
      diagnosticSessionId: session.id,
      recipientId: session.recipientId,
      directionId: specialist.directionId,
      specialistUserId: req.user.id,
      date: session.date,
      startTime,
      endTime,
      blockStatus: 'assigned',
      results: null,
      comment: null,
      createdBy: req.user.id
    }, { transaction: t });

    await ScheduleEvent.create({
      specialistUserId: req.user.id,
      recipientId: session.recipientId,
      directionId: specialist.directionId,
      assignmentId: assignment.id,
      type: 'diagnostic',
      title: 'Диагностика',
      date: session.date,
      startTime,
      endTime,
      status: 'scheduled',
      createdBy: req.user.id
    }, { transaction: t });

    if (session.status === 'open') {
      session.status = 'in_progress';
      await session.save({ transaction: t });
    }

    await t.commit();
    res.status(201).json({
      assignmentId: assignment.id,
      session: await viewById(session.id, req.user)
    });
  } catch (err) {
    await t.rollback();
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/sessions/:id/join', authMiddleware, roleMiddleware('teacher'), async (req, res) => {
  try {
    const specialist = await User.findByPk(req.user.id);
    if (!specialist?.directionId) {
      return res.status(400).json({
        message: 'У вас не указана профессиональная ориентированность — присоединиться нельзя. Обратитесь к администратору.'
      });
    }

    const session = await DiagnosticSession.findByPk(req.params.id);
    if (!session) return res.status(404).json({ message: 'Диагностика не найдена' });
    if (!isObservation(session.kind)) {
      return res.status(409).json({ message: 'К первичной диагностике нужно записаться с временем приёма' });
    }
    if (session.status === 'cancelled') {
      return res.status(409).json({ message: 'Диагностика отменена' });
    }
    if (session.status === 'completed') {
      return res.status(409).json({ message: 'По диагностике уже выдано заключение' });
    }

    const already = await DiagnosticAssignment.findOne({
      where: { diagnosticSessionId: session.id, specialistUserId: req.user.id }
    });
    if (already) {
      return res.status(409).json({ message: 'Вы уже участвуете в этой диагностике' });
    }

    await DiagnosticAssignment.create({
      sessionId: `S-${session.recipientId}-${String(session.date).slice(0, 10)}`,
      diagnosticSessionId: session.id,
      recipientId: session.recipientId,
      directionId: specialist.directionId,
      specialistUserId: req.user.id,
      date: session.date,
      startTime: null,
      endTime: null,
      blockStatus: 'assigned',
      results: null,
      comment: null,
      createdBy: req.user.id
    });

    if (session.status === 'open') {
      session.status = 'in_progress';
      await session.save();
    }

    res.status(201).json(await viewById(session.id, req.user));
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/sessions/:id/delegate', authMiddleware, roleMiddleware('teacher'), async (req, res) => {
  try {
    if (!hasSharedAccess(req.user)) {
      return res.status(403).json({ message: 'Нет права заполнять диагностику за других преподавателей' });
    }

    const targetId = parseInt(req.body?.specialistUserId, 10);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ message: 'Выберите преподавателя' });
    }
    const specialist = await User.findByPk(targetId);
    if (!specialist || specialist.role !== 'teacher') {
      return res.status(404).json({ message: 'Преподаватель не найден' });
    }
    if (!specialist.directionId) {
      return res.status(400).json({
        message: `У ${specialist.fullName} не указана профессиональная ориентированность. Обратитесь к администратору.`
      });
    }

    const session = await DiagnosticSession.findByPk(req.params.id);
    if (!session) return res.status(404).json({ message: 'Диагностика не найдена' });
    if (session.status === 'cancelled') {
      return res.status(409).json({ message: 'Диагностика отменена' });
    }
    if (session.status === 'completed') {
      return res.status(409).json({ message: 'По диагностике уже выдано заключение' });
    }

    const already = await DiagnosticAssignment.findOne({
      where: { diagnosticSessionId: session.id, specialistUserId: specialist.id }
    });
    if (already) {
      return res.status(409).json({ message: `${specialist.fullName} уже участвует в этой диагностике` });
    }

    await DiagnosticAssignment.create({
      sessionId: `S-${session.recipientId}-${String(session.date).slice(0, 10)}`,
      diagnosticSessionId: session.id,
      recipientId: session.recipientId,
      directionId: specialist.directionId,
      specialistUserId: specialist.id,
      date: session.date,
      startTime: null,
      endTime: null,
      blockStatus: 'assigned',
      results: null,
      comment: null,
      createdBy: req.user.id
    });

    if (session.status === 'open') {
      session.status = 'in_progress';
      await session.save();
    }

    res.status(201).json(await viewById(session.id, req.user));
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.patch('/assignments/:id/specialist', authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== 'admin' && !hasSharedAccess(req.user)) {
      return res.status(403).json({ message: 'Нет права менять преподавателя, за которого заполняется блок' });
    }

    const assignment = await DiagnosticAssignment.findByPk(req.params.id, { include: assignmentIncludes });
    if (!assignment) return res.status(404).json({ message: 'Блок не найден' });
    if (!assignment.diagnosticSessionId) {
      return res.status(409).json({ message: 'Блок не привязан к диагностике' });
    }
    if (assignment.blockStatus === 'completed') {
      return res.status(409).json({
        message: 'Этап уже сдан. Нажмите «Отредактировать блок», а затем меняйте преподавателя'
      });
    }

    const inSchedule = assignment.startTime || assignment.endTime
      || (await ScheduleEvent.count({ where: { assignmentId: assignment.id } })) > 0;
    if (inSchedule) {
      return res.status(409).json({
        message: 'У блока есть занятие в расписании — замену делает сотрудник через расписание'
      });
    }

    const targetId = parseInt(req.body?.specialistUserId, 10);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ message: 'Выберите преподавателя' });
    }
    if (targetId === assignment.specialistUserId) {
      return res.status(400).json({ message: 'Этот преподаватель уже указан' });
    }

    const specialist = await User.findByPk(targetId, {
      include: [{ model: Direction, as: 'direction', attributes: DIRECTION_ATTRS }]
    });
    if (!specialist || specialist.role !== 'teacher') {
      return res.status(404).json({ message: 'Преподаватель не найден' });
    }
    if (!specialist.directionId) {
      return res.status(400).json({
        message: `У ${specialist.fullName} не указана профессиональная ориентированность. Обратитесь к администратору.`
      });
    }

    const wasProfile = assignment.direction?.profileKey || null;
    const willProfile = specialist.direction?.profileKey || null;
    if (wasProfile && willProfile && wasProfile !== willProfile) {
      return res.status(400).json({
        message: `${specialist.fullName} другой профессиональной ориентированности — этот блок относится к другому бланку`
      });
    }

    const session = await DiagnosticSession.findByPk(assignment.diagnosticSessionId);
    if (!session) return res.status(404).json({ message: 'Диагностика не найдена' });
    if (session.status === 'cancelled') {
      return res.status(409).json({ message: 'Диагностика отменена' });
    }
    if (session.status === 'completed') {
      return res.status(409).json({ message: 'По диагностике уже выдано заключение' });
    }

    const busy = await DiagnosticAssignment.findOne({
      where: {
        diagnosticSessionId: session.id,
        specialistUserId: specialist.id,
        id: { [Op.ne]: assignment.id }
      }
    });
    if (busy) {
      return res.status(409).json({ message: `${specialist.fullName} уже участвует в этой диагностике` });
    }

    assignment.specialistUserId = specialist.id;
    assignment.directionId = specialist.directionId;
    await assignment.save();

    res.json(await viewById(session.id, req.user));
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/sessions/:id/cancel', authMiddleware, roleMiddleware('admin', 'employee'), async (req, res) => {
  try {
    const session = await DiagnosticSession.findByPk(req.params.id);
    if (!session) return res.status(404).json({ message: 'Заявка не найдена' });
    if (session.status === 'completed') {
      return res.status(409).json({ message: 'По заявке уже выдано заключение' });
    }

    const blocks = await DiagnosticAssignment.findAll({ where: { diagnosticSessionId: session.id } });
    const done = blocks.filter((b) => b.blockStatus === 'completed');
    if (done.length && req.user.role !== 'admin') {
      return res.status(409).json({
        message: `Нельзя отменить: ${done.length} этап(ов) уже заполнены специалистами`
      });
    }

    for (const b of blocks) {
      if (b.blockStatus === 'completed') continue;
      await ScheduleEvent.destroy({ where: { assignmentId: b.id } });
      await b.destroy();
    }

    session.status = 'cancelled';
    session.closedAt = new Date();
    await session.save();
    res.json({ message: 'Заявка отменена' });
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

async function evaluationContext(session) {
  const full = await DiagnosticSession.findByPk(session.id, {
    include: [{ model: Recipient, as: 'recipient', attributes: RECIPIENT_ATTRS }, ...primaryIncludes]
  });
  const ctx = contextFor(full, await completedPrimaries([full.recipientId]));
  if (!ctx.baseline || !ctx.primary) {
    return { error: { status: 422, message: 'Нет первичной диагностики по МКФ — эффективность курса посчитать не из чего' } };
  }
  const repeatBlocks = (full.assignments || []).filter((a) => a.blockStatus === 'completed' && isMkfResults(a.results));
  const repeatProfiles = new Set(repeatBlocks.map((a) => a.direction?.profileKey));
  const missingProfiles = Object.keys(ctx.baseline.profiles).filter((pk) => !repeatProfiles.has(pk));
  const sessionsDoneAuto = await ScheduleEvent.count({
    where: {
      recipientId: full.recipientId,
      type: 'lesson',
      status: 'completed',
      date: { [Op.between]: [date10(ctx.primary.date), date10(full.date)] }
    }
  });
  return {
    ctx,
    primaryResults: Object.values(ctx.baseline.profiles).flatMap((p) => p.results),
    repeatResults: repeatBlocks.map((a) => a.results),
    missingProfiles,
    sessionsDoneAuto
  };
}

router.get('/sessions/:id/evaluation', authMiddleware, roleMiddleware('admin', 'employee', 'teacher'), async (req, res) => {
  try {
    if (!canIssueConclusion(req.user) && !canSeeAllResults(req.user)) {
      return res.status(403).json({ message: 'Оценку эффективности видят те, кто выдаёт заключение или видит все результаты' });
    }
    const session = await DiagnosticSession.findByPk(req.params.id);
    if (!session) return res.status(404).json({ message: 'Диагностика не найдена' });
    if (sessionKindOf(session) !== 'final') {
      return res.status(400).json({ message: 'Эффективность курса считается по повторной (контрольной) диагностике' });
    }
    const ec = await evaluationContext(session);
    if (ec.error) return res.status(ec.error.status).json({ message: ec.error.message });
    const { evaluation } = buildEvaluation({
      primaryResults: ec.primaryResults,
      repeatResults: ec.repeatResults,
      input: {},
      sessionsDoneAuto: ec.sessionsDoneAuto
    });
    res.set('Cache-Control', 'no-store');
    res.json({
      R: evaluation.R,
      C: evaluation.C,
      sessionsPlanned: evaluation.P.sessionsPlanned,
      sessionsDoneAuto: ec.sessionsDoneAuto,
      missingProfiles: ec.missingProfiles.map((key) => ({ key, label: profileLabel(key) })),
      baselineDate: ec.ctx.baseline.date,
      baselineSessionId: ec.ctx.baseline.sessionId
    });
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.get('/sessions/:id/protocol', authMiddleware, roleMiddleware('admin', 'employee', 'teacher'), async (req, res) => {
  try {
    if (!canSeeAllResults(req.user) && !canIssueConclusion(req.user)) {
      return res.status(403).json({ message: 'Протокол доступен тем, кто видит все результаты или выдаёт заключение' });
    }
    const session = await loadSession(req.params.id);
    if (!session) return res.status(404).json({ message: 'Диагностика не найдена' });
    if (session.status === 'cancelled') return res.status(409).json({ message: 'Диагностика отменена' });
    const ctx = contextFor(session, await completedPrimaries([session.recipientId]));
    const buffer = await buildMkfProtocol({ session, ctx });
    const name = protocolFileName(session);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="protocol.docx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store'
    });
    res.send(buffer);
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Не удалось сформировать протокол' });
  }
});

router.post('/sessions/:id/conclusion', authMiddleware, async (req, res) => {
  try {
    if (!canIssueConclusion(req.user)) {
      return res.status(403).json({
        message: 'У вас нет права выдавать заключение по диагностике'
      });
    }
    const session = await DiagnosticSession.findByPk(req.params.id);
    if (!session) return res.status(404).json({ message: 'Заявка не найдена' });
    if (session.status === 'cancelled') {
      return res.status(409).json({ message: 'Заявка отменена' });
    }

    const summary = String(req.body.summary || '').trim();
    if (summary.length < 10) {
      return res.status(400).json({
        message: 'Заключение слишком короткое (минимум 10 символов)',
        field: 'summary'
      });
    }

    const existing = await DiagnosticConclusion.findOne({ where: { sessionId: session.id } });

    if (!existing) {
      const blocks = await DiagnosticAssignment.findAll({
        where: { diagnosticSessionId: session.id },
        include: [{ model: Direction, as: 'direction', attributes: DIRECTION_ATTRS }]
      });
      if (!blocks.length) {
        return res.status(422).json({ message: 'Ни один специалист ещё не провёл диагностику' });
      }
      const pending = blocks.filter((b) => b.blockStatus !== 'completed');
      const missing = isObservation(session.kind) ? [] : missingStages(blocks);
      const force = req.body.force === true && req.user.role === 'admin';
      if ((pending.length || missing.length) && !force) {
        const parts = [];
        if (missing.length) parts.push('не пройдены этапы ' + missing.map((s) => s.title).join(', '));
        if (pending.length) parts.push(`не сдано блоков: ${pending.length} из ${blocks.length}`);
        return res.status(422).json({
          message: (isObservation(session.kind)
            ? 'Заключение выдаётся после того, как все участники сдали наблюдения: '
            : 'Заключение выдаётся после этапов 01–03: ') + parts.join('; '),
          pending: pending.length,
          total: blocks.length,
          missingStages: missing,
          confirmable: req.user.role === 'admin'
        });
      }
    }

    let evaluation = null;
    if (sessionKindOf(session) === 'final') {
      const ec = await evaluationContext(session);
      if (ec.error) return res.status(ec.error.status).json({ message: ec.error.message });
      const force = req.body.force === true && req.user.role === 'admin';
      if (ec.missingProfiles.length && !force) {
        return res.status(422).json({
          message: 'Повторная диагностика не проведена по направлениям: ' +
                   ec.missingProfiles.map(profileLabel).join(', ') +
                   '. Без них реабилитационный эффект и достижение целей посчитаются неполно',
          missingProfiles: ec.missingProfiles,
          confirmable: req.user.role === 'admin'
        });
      }
      const built = buildEvaluation({
        primaryResults: ec.primaryResults,
        repeatResults: ec.repeatResults,
        input: req.body.evaluation || {},
        sessionsDoneAuto: ec.sessionsDoneAuto
      });
      if (built.errors.length) {
        return res.status(400).json({ message: 'Оценка эффективности: ' + built.errors.join('; '), field: 'evaluation' });
      }
      evaluation = built.evaluation;
    }

    const recommendations = String(req.body.recommendations || '').trim() || null;

    const rawVerdict = String(req.body.verdict || '').trim();
    if (rawVerdict && !VERDICTS.includes(rawVerdict)) {
      return res.status(400).json({
        message: 'Недопустимое решение по итогам диагностики',
        field: 'verdict'
      });
    }

    if (existing) {
      existing.summary = summary;
      existing.recommendations = recommendations;
      if (rawVerdict) existing.verdict = rawVerdict;
      if (evaluation) existing.evaluation = evaluation;
      existing.authorId = req.user.id;
      existing.issuedAt = new Date();
      await existing.save();
    } else {
      await DiagnosticConclusion.create({
        sessionId: session.id,
        recipientId: session.recipientId,
        verdict: rawVerdict || null,
        summary,
        recommendations,
        evaluation,
        authorId: req.user.id,
        issuedAt: new Date()
      });
    }

    session.status = 'completed';
    session.closedAt = new Date();
    await session.save();

    res.status(201).json(await viewById(session.id, req.user));
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/assignments', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  const t = await sequelize.startUnmanagedTransaction();
  try {
    let { recipientId, directionId, specialistUserId, date, startTime, endTime, comment, sessionId } = req.body;
    if (!recipientId || !directionId || !specialistUserId || !date || !startTime || !endTime) {
      await t.rollback();
      return res.status(400).json({ message: 'Заполните реабилитанта, тип, специалиста, дату и время' });
    }
    startTime = normTime(startTime);
    endTime = normTime(endTime);
    if (toMinutes(endTime) <= toMinutes(startTime)) {
      await t.rollback();
      return res.status(400).json({ message: 'Время окончания должно быть позже начала' });
    }

    const specialist = await User.findByPk(specialistUserId);
    if (!specialist) {
      await t.rollback();
      return res.status(400).json({ message: 'Специалист не найден' });
    }

    const readiness = await getRecipientReadiness(recipientId);
    if (!readiness) {
      await t.rollback();
      return res.status(404).json({ message: 'Реабилитант не найден' });
    }
    const force = req.body.force === true && req.user.role === 'admin';
    if (readiness.errors.length) {
      await t.rollback();
      return res.status(422).json({
        message: 'Нельзя назначить диагностику: сначала устраните препятствия',
        blockers: readiness.errors,
        readiness
      });
    }
    if (!force && readiness.warnings.length) {
      await t.rollback();
      return res.status(422).json({
        message: 'Есть предупреждения — подтвердите назначение',
        blockers: readiness.warnings,
        confirmable: req.user.role === 'admin',
        readiness
      });
    }

    const conflict = await findConflict(specialistUserId, date, startTime, endTime);
    if (conflict) {
      await t.rollback();
      return res.status(409).json({
        message: `Слот занят: у специалиста уже есть событие ${conflict.startTime}–${conflict.endTime}`
      });
    }

    const ownConflict = await findRecipientSlotConflict(recipientId, date, startTime, endTime);
    if (ownConflict) {
      await t.rollback();
      const who = ownConflict.specialist?.fullName || '';
      return res.status(409).json({
        message: `Реабилитант уже занят ${ownConflict.startTime}–${ownConflict.endTime}` +
                 `${who ? ' (' + who + ')' : ''}`
      });
    }

    const assignment = await DiagnosticAssignment.create({
      sessionId: sessionId || `S-${recipientId}-${date}`,
      recipientId,
      directionId,
      specialistUserId,
      date,
      startTime,
      endTime,
      blockStatus: 'assigned',
      results: null,
      comment: comment || null,
      createdBy: req.user.id
    }, { transaction: t });

    await ScheduleEvent.create({
      specialistUserId,
      recipientId,
      directionId,
      assignmentId: assignment.id,
      type: 'diagnostic',
      title: 'Диагностика',
      date,
      startTime,
      endTime,
      status: 'scheduled',
      createdBy: req.user.id
    }, { transaction: t });

    await t.commit();
    const full = await DiagnosticAssignment.findByPk(assignment.id, { include: assignmentIncludes });
    res.status(201).json(full);
  } catch (err) {
    await t.rollback();
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

async function siblingBlocks(assignment) {
  const where = {};
  if (assignment.diagnosticSessionId) {
    where.diagnosticSessionId = assignment.diagnosticSessionId;
  } else {
    where.recipientId = assignment.recipientId;
    if (assignment.sessionId) where.sessionId = assignment.sessionId;
    else where.date = assignment.date;
  }
  return DiagnosticAssignment.findAll({
    where,
    include: [
      { model: Direction, as: 'direction', attributes: DIRECTION_ATTRS },
      { model: User, as: 'specialist', attributes: SPECIALIST_ATTRS }
    ],
    order: [['startTime', 'ASC']]
  });
}

async function sessionSummary(assignment, viewer) {
  const siblings = await siblingBlocks(assignment);
  const total = siblings.length;
  const completed = siblings.filter(a => a.blockStatus === 'completed').length;
  return {
    sessionId: assignment.diagnosticSessionId || null,
    total,
    completed,
    fullyCompleted: total > 0 && completed === total,
    canViewAll: canSeeAllResults(viewer),
    canConclude: canIssueConclusion(viewer),
    siblings: siblings.map(a => serializeBlock(a, viewer))
  };
}

router.get('/assignments/:id', authMiddleware, async (req, res) => {
  try {
    const assignment = await DiagnosticAssignment.findByPk(req.params.id, { include: assignmentIncludes });
    if (!assignment) return res.status(404).json({ message: 'Назначение не найдено' });
    const mine = assignment.specialistUserId === req.user.id;
    if (!mine && !canSeeAllResults(req.user)) {
      return res.status(403).json({ message: 'Доступ запрещён: это блок другого специалиста' });
    }
    const session = await sessionSummary(assignment, req.user);
    const bc = await blockContext(assignment);
    const base = bc.kind === 'primary' ? null : bc.ctx.baseline?.profiles?.[bc.profileKey] || null;
    res.json({
      assignment,
      session,
      sheet: {
        kind: bc.kind,
        kindTitle: KIND_TITLES[bc.kind] || KIND_TITLES.primary,
        profileKey: bc.profileKey,
        ageGroup: isMkfResults(assignment.results) ? assignment.results.ageGroup || bc.ctx.ageGroup : bc.ctx.ageGroup,
        ageGroupLabel: bc.ctx.ageGroup ? ageGroupLabel(bc.ctx.ageGroup) : '',
        format: !assignment.results || isMkfResults(assignment.results) ? 'mkf' : 'legacy',
        baseline: base ? { scores: base.scores, goals: base.goals, plannedSessions: base.plannedSessions } : null,
        baselineDate: base ? bc.ctx.baseline.date : null,
        locked: lockedReason(assignment, bc)
      },
      canEdit: ownsAssignment(req.user, assignment),
      canViewAll: canSeeAllResults(req.user),
      canConclude: canIssueConclusion(req.user)
    });
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

async function blockContext(assignment) {
  const direction = assignment.directionId
    ? await Direction.findByPk(assignment.directionId, { attributes: DIRECTION_ATTRS })
    : null;
  const session = assignment.diagnosticSessionId
    ? await DiagnosticSession.findByPk(assignment.diagnosticSessionId, {
        include: [{ model: Recipient, as: 'recipient', attributes: RECIPIENT_ATTRS }]
      })
    : null;
  const base = session || {
    id: null,
    recipientId: assignment.recipientId,
    kind: 'primary',
    date: assignment.date,
    recipient: await Recipient.findByPk(assignment.recipientId, { attributes: RECIPIENT_ATTRS })
  };
  const kind = sessionKindOf(base);
  const ctx = contextFor(base, kind === 'primary' ? new Map() : await completedPrimaries([base.recipientId]));
  const profileKey = direction?.profileKey || null;
  return {
    session,
    profileKey,
    kind,
    ctx,
    baselineGoals: ctx.baseline?.profiles?.[profileKey]?.goals || []
  };
}

function lockedReason(assignment, bc) {
  if (bc.session?.status === 'completed') return 'Диагностика закрыта заключением — бланки зафиксированы';
  if (bc.session?.status === 'cancelled') return 'Диагностика отменена';
  if (assignment.blockStatus === 'completed') return 'Этап уже сдан — чтобы что-то изменить, верните его в работу';
  return null;
}

function prepareResults(bc, raw) {
  if (raw === null) return { results: null };
  if (!bc.profileKey) {
    return { status: 400, message: 'У блока не указано направление — бланк МКФ не к чему привязать' };
  }
  if (!isMkfResults(raw)) {
    return { status: 409, message: 'Бланк устарел: диагностика теперь заполняется по МКФ. Обновите страницу' };
  }
  const { results, errors } = sanitizeMkfResults(bc.profileKey, raw, {
    kind: bc.kind,
    ageGroup: bc.ctx.ageGroup,
    baselineGoals: bc.baselineGoals
  });
  if (errors.length) return { status: 400, message: errors[0], errors };
  return { results };
}

function cleanComment(value) {
  const text = String(value ?? '').trim();
  return text ? text.slice(0, 4000) : null;
}

router.patch('/assignments/:id', authMiddleware, async (req, res) => {
  try {
    const assignment = await DiagnosticAssignment.findByPk(req.params.id);
    if (!assignment) return res.status(404).json({ message: 'Назначение не найдено' });
    if (!ownsAssignment(req.user, assignment)) {
      return res.status(403).json({ message: 'Можно редактировать только свой блок' });
    }
    const bc = await blockContext(assignment);
    const locked = lockedReason(assignment, bc);
    if (locked) return res.status(409).json({ message: locked });
    const { results, comment } = req.body;
    if (results !== undefined) {
      const prepared = prepareResults(bc, results);
      if (prepared.message) {
        return res.status(prepared.status).json({ message: prepared.message, errors: prepared.errors || [] });
      }
      assignment.results = prepared.results;
    }
    if (comment !== undefined) assignment.comment = cleanComment(comment);
    await assignment.save();
    res.json(assignment);
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/assignments/:id/complete', authMiddleware, async (req, res) => {
  try {
    const assignment = await DiagnosticAssignment.findByPk(req.params.id);
    if (!assignment) return res.status(404).json({ message: 'Назначение не найдено' });
    if (!ownsAssignment(req.user, assignment)) {
      return res.status(403).json({ message: 'Можно завершать только свой этап' });
    }
    const bc = await blockContext(assignment);
    const locked = lockedReason(assignment, bc);
    if (locked) return res.status(409).json({ message: locked });
    const { results, comment } = req.body;
    const prepared = prepareResults(bc, results !== undefined ? results : assignment.results);
    if (prepared.message) {
      return res.status(prepared.status).json({ message: prepared.message, errors: prepared.errors || [] });
    }
    if (!prepared.results) {
      return res.status(422).json({ message: 'Бланк МКФ не заполнен' });
    }
    const problems = completionErrors(bc.profileKey, prepared.results, { kind: bc.kind, ageGroup: bc.ctx.ageGroup });
    if (problems.length) {
      return res.status(422).json({ message: 'Бланк заполнен не полностью: ' + problems[0], errors: problems });
    }
    assignment.results = prepared.results;
    if (comment !== undefined) assignment.comment = cleanComment(comment);
    assignment.blockStatus = 'completed';
    assignment.completedAt = new Date();
    await assignment.save();

    await ScheduleEvent.update(
      { status: 'completed' },
      { where: { assignmentId: assignment.id } }
    );

    const session = await sessionSummary(assignment, req.user);
    res.json({ assignment, session });
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/assignments/:id/reopen', authMiddleware, async (req, res) => {
  try {
    const assignment = await DiagnosticAssignment.findByPk(req.params.id);
    if (!assignment) return res.status(404).json({ message: 'Назначение не найдено' });
    if (!ownsAssignment(req.user, assignment)) {
      return res.status(403).json({ message: 'Доступ запрещён' });
    }
    if (assignment.diagnosticSessionId) {
      const session = await DiagnosticSession.findByPk(assignment.diagnosticSessionId, { attributes: ['id', 'status'] });
      if (session?.status === 'completed') {
        return res.status(409).json({ message: 'Диагностика закрыта заключением — бланки зафиксированы' });
      }
      if (session?.status === 'cancelled') {
        return res.status(409).json({ message: 'Диагностика отменена' });
      }
    }
    assignment.blockStatus = 'assigned';
    assignment.completedAt = null;
    await assignment.save();
    await ScheduleEvent.update(
      { status: 'scheduled' },
      { where: { assignmentId: assignment.id } }
    );
    const session = await sessionSummary(assignment, req.user);
    res.json({ assignment, session });
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/assignments/:id/release', authMiddleware, async (req, res) => {
  try {
    const assignment = await DiagnosticAssignment.findByPk(req.params.id);
    if (!assignment) return res.status(404).json({ message: 'Назначение не найдено' });
    if (!ownsAssignment(req.user, assignment)) {
      return res.status(403).json({ message: 'Можно освободить только свой блок' });
    }
    if (assignment.blockStatus === 'completed' && req.user.role !== 'admin') {
      return res.status(409).json({
        message: 'Этап уже завершён — сначала верните его в работу'
      });
    }

    const sessionId = assignment.diagnosticSessionId;
    await ScheduleEvent.destroy({ where: { assignmentId: assignment.id } });
    await assignment.destroy();

    if (sessionId) {
      const left = await DiagnosticAssignment.count({ where: { diagnosticSessionId: sessionId } });
      if (!left) {
        await DiagnosticSession.update({ status: 'open' }, { where: { id: sessionId, status: 'in_progress' } });
      }
    }
    res.json({ message: 'Блок освобождён', sessionId: sessionId || null });
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

export default router;
