import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isolateDatabase, fakeAuth, serve, createStubs, send, json } from './helpers/routeHarness.js';

isolateDatabase();

const { authMiddleware } = await import('../middleware/auth.js');
const models = await import('../models/index.js');
const { default: recipientsRouter } = await import('../routes/recipients.js');
const { default: listsRouter } = await import('../routes/lists.js');
const { default: usersRouter } = await import('../routes/users.js');
const { default: diagnosticsRouter } = await import('../routes/diagnostics.js');
const { default: documentsRouter } = await import('../routes/documents.js');
const { default: groupsRouter } = await import('../routes/groups.js');
const { default: scheduleRouter } = await import('../routes/schedule.js');
const { redactRecipient } = await import('../services/dataAccess.js');

const { User, Recipient, AccessGrant, AccessLog, AdminAuditLog, LegalRepresentative, ReResult,
  RecipientDoc, RecipientDocVersion, ReGroup, ScheduleEvent } = models;

const teacher = { id: 5, role: 'teacher', firstName: 'Анна', lastName: 'Иванова', email: 't@test.local', canViewAllResults: false };
const employee = { id: 6, role: 'employee', firstName: 'Олег', lastName: 'Петров', email: 'e@test.local' };
const admin = { id: 1, role: 'admin', firstName: 'Админ', lastName: 'Главный', email: 'a@test.local' };

function noGrants(stubs, accessLog = []) {
  stubs.set(AccessGrant, 'findAll', async () => []);
  stubs.set(Recipient, 'findAll', async () => []);
  stubs.set(AccessLog, 'create', async (row) => { accessLog.push(row); return row; });
}

describe('Реабилитанты: бланк зачисления только с открытым доступом, сортировка списка', () => {
  let srv; let auth; let stubs; let accessLog;

  before(async () => {
    auth = fakeAuth(recipientsRouter, authMiddleware);
    srv = await serve('/recipients', recipientsRouter);
  });
  after(() => srv.close());
  beforeEach(() => { stubs = createStubs(); accessLog = []; noGrants(stubs, accessLog); });
  afterEach(() => stubs.restoreAll());

  for (const who of [teacher, employee]) {
    it(`${who.role} без открытого доступа получает 403, отказ пишется в журнал`, async () => {
      auth.as(who);
      const res = await fetch(srv.url('/42/enrollment/contract/file')).then(json);
      assert.equal(res.status, 403);
      assert.equal(res.body.category, 'passport');
      assert.match(res.body.message, /откройте данные карточки/i);
      assert.equal(accessLog.length, 1);
      assert.equal(accessLog[0].action, 'denied');
      assert.equal(accessLog[0].recipientId, 42);
      assert.equal(accessLog[0].userId, who.id);
    });
  }

  for (const sort of ['__proto__', 'constructor', 'toString']) {
    it(`sort=${sort} не подменяет порядок сортировки`, async () => {
      let seen = null;
      stubs.set(ReGroup, 'findAll', async () => []);
      stubs.set(Recipient, 'findAndCountAll', async (options) => { seen = options; return { count: 0, rows: [] }; });
      auth.as(employee);
      const res = await fetch(srv.url(`/?sort=${sort}`)).then(json);
      assert.equal(res.status, 200);
      assert.deepEqual(seen.order, [['id', 'DESC']]);
    });
  }
});

describe('Список законных представителей', () => {
  let srv; let auth; let stubs; let seenOptions;

  before(async () => {
    auth = fakeAuth(listsRouter, authMiddleware);
    srv = await serve('/lists', listsRouter);
  });
  after(() => srv.close());
  beforeEach(() => {
    stubs = createStubs();
    seenOptions = null;
    stubs.set(LegalRepresentative, 'findAll', async (options) => {
      seenOptions = options;
      return [{ id: 3, lastName: 'Сидорова', firstName: 'Мария', middleName: 'Ивановна', telephone: '+7 (900) 000-00-00', email: 'rep@test.local' }];
    });
  });
  afterEach(() => stubs.restoreAll());

  it('педагогу недоступен', async () => {
    auth.as(teacher);
    const res = await fetch(srv.url('/representatives')).then(json);
    assert.equal(res.status, 403);
    assert.equal(seenOptions, null);
  });

  it('сотруднику — только ФИО, без телефонов и почты', async () => {
    auth.as(employee);
    const res = await fetch(srv.url('/representatives')).then(json);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, [{ id: 3, lastName: 'Сидорова', firstName: 'Мария', middleName: 'Ивановна', fullName: 'Сидорова Мария Ивановна' }]);
    assert.ok(!seenOptions.attributes.includes('telephone'));
    assert.ok(!seenOptions.attributes.includes('email'));
  });
});

describe('Направление специалиста меняет только администратор', () => {
  let srv; let auth; let stubs; let target; let audit;

  before(async () => {
    auth = fakeAuth(usersRouter, authMiddleware);
    srv = await serve('/users', usersRouter);
  });
  after(() => srv.close());
  beforeEach(() => {
    stubs = createStubs();
    audit = [];
    target = {
      id: teacher.id, role: 'teacher', email: teacher.email, directionId: 1, passwordHash: 'x',
      canConclude: false, canViewAllResults: false, canFillForOthers: false, saved: 0,
      async save() { this.saved += 1; },
      toJSON() { const { save, toJSON, saved, ...rest } = this; return rest; }
    };
    stubs.set(User, 'findByPk', async () => target);
    stubs.set(AdminAuditLog, 'create', async (row) => { audit.push(row); return row; });
  });
  afterEach(() => stubs.restoreAll());

  it('педагог не может сменить своё направление', async () => {
    auth.as(teacher);
    const res = await send(srv.url(`/${teacher.id}`), 'PUT', { directionId: 2 });
    assert.equal(res.status, 403);
    assert.equal(res.body.field, 'directionId');
    assert.equal(target.saved, 0);
    assert.equal(target.directionId, 1);
  });

  it('то же направление повторно — не ошибка', async () => {
    auth.as(teacher);
    const res = await send(srv.url(`/${teacher.id}`), 'PUT', { directionId: '1', cabinet: '12' });
    assert.equal(res.status, 200);
    assert.equal(target.directionId, '1');
  });

  it('администратор меняет направление, смена попадает в журнал', async () => {
    auth.as(admin);
    const res = await send(srv.url(`/${teacher.id}`), 'PUT', { directionId: 2 });
    assert.equal(res.status, 200);
    assert.equal(target.directionId, 2);
    assert.equal(res.body.passwordHash, undefined);
    const entry = audit.find((a) => a.action === 'rights.change');
    assert.deepEqual(entry.details, { field: 'directionId', from: 1, to: 2 });
  });
});

describe('Старые результаты диагностики: только свои', () => {
  let srv; let auth; let stubs; let row; let listOptions;

  before(async () => {
    auth = fakeAuth(diagnosticsRouter, authMiddleware);
    srv = await serve('/diagnostics', diagnosticsRouter);
  });
  after(() => srv.close());
  beforeEach(() => {
    stubs = createStubs();
    listOptions = null;
    row = {
      id: 9, idSpecialist: 77, idRecipient: 4, patches: [], destroyed: false,
      async update(patch) { this.patches.push(patch); Object.assign(this, patch); },
      async destroy() { this.destroyed = true; },
      specialist: null,
      toJSON() { return { id: this.id, idSpecialist: this.idSpecialist, idRecipient: this.idRecipient }; }
    };
    stubs.set(ReResult, 'findByPk', async () => row);
    stubs.set(ReResult, 'findAndCountAll', async (options) => { listOptions = options; return { count: 0, rows: [] }; });
  });
  afterEach(() => stubs.restoreAll());

  it('чужой результат педагог не правит и не удаляет', async () => {
    auth.as(teacher);
    assert.equal((await send(srv.url('/9'), 'PUT', { published: true })).status, 403);
    assert.equal((await send(srv.url('/9'), 'DELETE')).status, 403);
    assert.deepEqual(row.patches, []);
    assert.equal(row.destroyed, false);
  });

  it('свой результат правит, но переназначить специалиста не может', async () => {
    row.idSpecialist = teacher.id;
    auth.as(teacher);
    const res = await send(srv.url('/9'), 'PUT', { published: true, idSpecialist: 77 });
    assert.equal(res.status, 200);
    assert.deepEqual(row.patches, [{ published: true }]);
  });

  it('список педагога ограничен его результатами, страница не больше 200', async () => {
    auth.as(teacher);
    const res = await fetch(srv.url('/?specialistId=77&limit=100000')).then(json);
    assert.equal(res.status, 200);
    assert.equal(listOptions.where.idSpecialist, teacher.id);
    assert.equal(listOptions.limit, 200);
  });

  it('мусор в фильтре — 400', async () => {
    auth.as(admin);
    const res = await fetch(srv.url('/?recipientId=abc')).then(json);
    assert.equal(res.status, 400);
    assert.equal(listOptions, null);
  });
});

describe('Ответ на правку анкеты документов не раскрывает закрытые поля', () => {
  let srv; let auth; let stubs; let doc;

  before(async () => {
    auth = fakeAuth(documentsRouter, authMiddleware);
    srv = await serve('/documents', documentsRouter);
  });
  after(() => srv.close());
  beforeEach(() => {
    stubs = createStubs();
    noGrants(stubs);
    const data = {
      id: 3, recipientId: 7, docType: 'Паспорт', docSeries: '4510', docNumber: '123456',
      docIssuer: 'ОВД', snils: '123-456-789 00', regAddress: 'Москва', specialNote: 'старое'
    };
    doc = {
      ...data,
      get(key) { return this[key]; },
      async update(patch) { Object.assign(this, patch); },
      toJSON() { const { get, update, toJSON, ...rest } = this; return rest; }
    };
    stubs.set(RecipientDoc, 'findByPk', async () => doc);
    stubs.set(RecipientDocVersion, 'create', async (row) => row);
  });
  afterEach(() => stubs.restoreAll());

  it('сотрудник без открытого доступа не получает паспорт и СНИЛС в ответе', async () => {
    auth.as(employee);
    const res = await send(srv.url('/3'), 'PUT', { reason: 'Исправление опечатки', specialNote: 'новое' });
    assert.equal(res.status, 200);
    assert.equal(res.body.doc.docNumber, null);
    assert.equal(res.body.doc.docSeries, null);
    assert.equal(res.body.doc.snils, null);
    assert.equal(res.body.doc.regAddress, null);
    assert.equal(res.body.doc.hiddenCategories, undefined);
    assert.equal(doc.specialNote, 'новое');
  });

  it('администратор видит обновлённую анкету целиком', async () => {
    auth.as(admin);
    const res = await send(srv.url('/3'), 'PUT', { reason: 'Исправление опечатки', specialNote: 'другое' });
    assert.equal(res.status, 200);
    assert.equal(res.body.doc.docNumber, '123456');
  });
});

describe('Карточка: признак сенсорных особенностей при закрытых медданных', () => {
  const card = (note) => ({ id: 7, comment: 'бабушка', diagnosis: 'F84', docs: [{ recipientId: 7, specialNote: note }] });
  const noGrantReq = { user: employee, _grants: new Set(), _ownCards: new Set() };

  it('текст скрыт, но карточка знает, что особенности есть', () => {
    const out = redactRecipient(card('Боится громких звуков'), noGrantReq);
    assert.equal(out.docs[0].specialNote, null);
    assert.equal(out.diagnosis, null);
    assert.equal(out.hasSensoryNote, true);
    assert.ok(out.hiddenCategories.includes('medical'));
  });

  it('пустая заметка — признака нет', () => {
    assert.equal(redactRecipient(card('   '), noGrantReq).hasSensoryNote, false);
    assert.equal(redactRecipient(card(null), noGrantReq).hasSensoryNote, false);
  });

  it('администратор видит текст', () => {
    const out = redactRecipient(card('Боится громких звуков'), { user: admin });
    assert.equal(out.docs[0].specialNote, 'Боится громких звуков');
    assert.equal(out.hasSensoryNote, true);
  });
});

describe('Список групп: размер страницы и поиск', () => {
  let srv; let auth; let stubs; let options;

  before(async () => {
    auth = fakeAuth(groupsRouter, authMiddleware);
    srv = await serve('/groups', groupsRouter);
  });
  after(() => srv.close());
  beforeEach(() => {
    stubs = createStubs();
    options = null;
    stubs.set(ReGroup, 'findAndCountAll', async (o) => { options = o; return { count: 0, rows: [] }; });
  });
  afterEach(() => stubs.restoreAll());

  it('огромный limit урезается, спецсимволы LIKE экранируются', async () => {
    auth.as(admin);
    const res = await fetch(srv.url(`/?limit=1000000&page=-5&search=${encodeURIComponent('50%_')}`)).then(json);
    assert.equal(res.status, 200);
    assert.equal(options.limit, 200);
    assert.equal(options.offset, 0);
    const like = Object.getOwnPropertySymbols(options.where.groupName).map((s) => options.where.groupName[s])[0];
    assert.equal(like, '%50\\%\\_%');
  });

  it('повтор параметра search не ломает запрос', async () => {
    auth.as(admin);
    const res = await fetch(srv.url('/?search=a&search=b')).then(json);
    assert.equal(res.status, 200);
    assert.equal(options.where.groupName, undefined);
  });
});

describe('Расписание: проверка параметров периода', () => {
  let srv; let auth; let stubs; let calls;

  before(async () => {
    auth = fakeAuth(scheduleRouter, authMiddleware);
    srv = await serve('/schedule', scheduleRouter);
  });
  after(() => srv.close());
  beforeEach(() => {
    stubs = createStubs();
    calls = [];
    stubs.set(ScheduleEvent, 'findAll', async (o) => { calls.push(o); return []; });
  });
  afterEach(() => stubs.restoreAll());

  for (const query of ['from=2026-13', 'to=yesterday', 'from=2026-12-01&from=2026-12-02', 'type=lesson%27--']) {
    it(`отклоняет ${query}`, async () => {
      auth.as(employee);
      const res = await fetch(srv.url(`/events?${query}`)).then(json);
      assert.equal(res.status, 400);
      assert.equal(calls.length, 0);
    });
  }

  it('корректный период проходит', async () => {
    auth.as(employee);
    const res = await fetch(srv.url('/events?from=2026-12-01&to=2026-12-07&type=diagnostic')).then(json);
    assert.equal(res.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].where.type, 'diagnostic');
  });
});
