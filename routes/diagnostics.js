import express from 'express';
import { authMiddleware, roleMiddleware } from '../middleware/auth.js';
import { logError } from '../middleware/errorHandler.js';
import { ReResult, Recipient, Direction, User, ScheduleEvent, sequelize } from '../models/index.js';

const router = express.Router();

const resultInclude = [
  { model: Recipient, as: 'recipient', attributes: ['id', 'firstName', 'middleName', 'lastName'] },
  { model: Direction, as: 'direction', attributes: ['id', 'name', 'profileKey'] },
  { model: User, as: 'specialist', attributes: ['id', 'firstName', 'lastName', 'email'] }
];

const specialistName = (u) =>
  u ? ([u.lastName, u.firstName].filter(Boolean).join(' ').trim() || u.email) : null;

function serializeResult(row) {
  const json = row.toJSON();
  json.specialist = row.specialist
    ? { id: row.specialist.id, fullName: specialistName(row.specialist) }
    : null;
  return json;
}

const MAX_PAGE_LIMIT = 200;

const idParam = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const ownsResult = (user, result) =>
  user.role === 'admin' || (result.idSpecialist != null && result.idSpecialist === user.id);

const denyForeignResult = (req, res, result) => {
  req.log?.warn({ userId: req.user.id, resultId: result.id, method: req.method }, 'попытка изменить чужой результат диагностики');
  return res.status(403).json({ message: 'Изменять результат может только специалист, который его внёс, или администратор' });
};

router.get('/', authMiddleware, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, parseInt(req.query.limit) || 15));
    const offset = (page - 1) * limit;

    const where = {};
    for (const [param, column] of [['recipientId', 'idRecipient'], ['directionId', 'idDirection'], ['specialistId', 'idSpecialist']]) {
      if (req.query[param] === undefined) continue;
      const id = idParam(req.query[param]);
      if (!id) return res.status(400).json({ message: 'Некорректный идентификатор в фильтре' });
      where[column] = id;
    }
    if (req.user.role === 'teacher' && !req.user.canViewAllResults) where.idSpecialist = req.user.id;

    const { count, rows } = await ReResult.findAndCountAll({
      where,
      limit,
      offset,
      include: resultInclude,
      order: [['date', 'DESC']]
    });

    res.json({
      data: rows.map(serializeResult),
      total: count,
      page,
      limit,
      totalPages: Math.ceil(count / limit)
    });
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.post('/', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  const t = await sequelize.startUnmanagedTransaction();
  try {
    const { idRecipient, idDirection, idSpecialist, date, results, published } = req.body;
    const result = await ReResult.create({
      idRecipient,
      idDirection,
      idSpecialist,
      date,
      results: results ?? {},
      published: published ?? false
    }, { transaction: t });

    if (idRecipient && idSpecialist && date) {
      const existing = await ScheduleEvent.findOne({
        where: {
          specialistUserId: idSpecialist,
          recipientId: idRecipient,
          directionId: idDirection ?? null,
          date,
          type: 'diagnostic'
        },
        transaction: t
      });
      if (!existing) {
        await ScheduleEvent.create({
          specialistUserId: idSpecialist,
          recipientId: idRecipient,
          directionId: idDirection ?? null,
          type: 'diagnostic',
          title: 'Диагностика',
          date,
          startTime: '09:00:00',
          endTime: '09:30:00',
          status: 'scheduled',
          createdBy: req.user.id
        }, { transaction: t });
      }
    }

    await t.commit();
    const full = await ReResult.findByPk(result.id, { include: resultInclude });
    res.status(201).json(serializeResult(full));
  } catch (err) {
    await t.rollback();
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.put('/:id', authMiddleware, roleMiddleware('admin', 'teacher', 'employee'), async (req, res) => {
  try {
    const result = await ReResult.findByPk(req.params.id);
    if (!result) return res.status(404).json({ message: 'Запись не найдена' });
    if (!ownsResult(req.user, result)) return denyForeignResult(req, res, result);
    const { idRecipient, idDirection, idSpecialist, date, results, published } = req.body;
    const patch = {};
    if (idRecipient !== undefined) patch.idRecipient = idRecipient;
    if (idDirection !== undefined) patch.idDirection = idDirection;
    if (idSpecialist !== undefined && req.user.role === 'admin') patch.idSpecialist = idSpecialist;
    if (date !== undefined) patch.date = date;
    if (results !== undefined) patch.results = results;
    if (published !== undefined) patch.published = published;
    await result.update(patch);
    const full = await ReResult.findByPk(result.id, { include: resultInclude });
    res.json(serializeResult(full));
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

router.delete('/:id', authMiddleware, roleMiddleware('admin', 'teacher', 'employee'), async (req, res) => {
  try {
    const result = await ReResult.findByPk(req.params.id);
    if (!result) return res.status(404).json({ message: 'Запись не найдена' });
    if (!ownsResult(req.user, result)) return denyForeignResult(req, res, result);
    await result.destroy();
    res.json({ message: 'Запись удалена' });
  } catch (err) {
    logError(req, err);
    res.status(500).json({ message: 'Ошибка сервера' });
  }
});

export default router;
