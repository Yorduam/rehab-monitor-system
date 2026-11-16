import { test } from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import {
  MKF_CATEGORIES, ageGroupTotals, ageGroupOf, categoriesFor, sheetRows, sanitizeMkfResults,
  completionErrors, rehabEffect, goalsScore, completenessScore, buildEvaluation, mergeScores,
  dynamicsOf, effectLevel, blockProgress, emptyMkfResults, isMkfResults
} from '../src/utils/mkf.js';
import { buildMkfProtocol, protocolFileName } from '../services/mkfProtocol.js';

const fill = (profile, ageGroup, value) =>
  Object.fromEntries(categoriesFor(profile, ageGroup).map((c) => [c.code, typeof value === 'function' ? value(c) : value]));

test('каталог: 54 категории и итоги по возрастам как в документе', () => {
  assert.equal(MKF_CATEGORIES.length, 54);
  assert.deepEqual(ageGroupTotals(), { '4-7': 41, '8-11': 50, '12-17': 51, '18+': 53 });
  const counts = (profile) => ['4-7', '8-11', '12-17', '18+'].map((g) => categoriesFor(profile, g).length);
  assert.deepEqual(counts('psy'), [19, 21, 22, 24]);
  assert.deepEqual(counts('log'), [13, 20, 20, 20]);
  assert.deepEqual(counts('afk'), [4, 4, 4, 4]);
  assert.deepEqual(counts('vocal'), [1, 1, 1, 1]);
  assert.deepEqual(counts('theatre'), [3, 3, 3, 3]);
  assert.deepEqual(counts('instrument'), [1, 1, 1, 1]);
  assert.deepEqual(counts('izo'), [1, 1, 1, 1]);
});

test('возрастные группы: младше 4 лет — в группу 4–7, границы 8/12/18', () => {
  assert.equal(ageGroupOf(3), '4-7');
  assert.equal(ageGroupOf(7), '4-7');
  assert.equal(ageGroupOf(8), '8-11');
  assert.equal(ageGroupOf(11), '8-11');
  assert.equal(ageGroupOf(12), '12-17');
  assert.equal(ageGroupOf(17), '12-17');
  assert.equal(ageGroupOf(18), '18+');
  assert.equal(ageGroupOf(null), null);
});

test('бланк группирует подкатегории под заголовком группы', () => {
  const rows = sheetRows('psy', '12-17');
  const groupIdx = rows.findIndex((r) => r.type === 'group' && r.code === 'b140');
  assert.ok(groupIdx >= 0);
  assert.equal(rows[groupIdx + 1].code, 'b1400');
  assert.equal(rows.filter((r) => r.type === 'item').length, 22);
});

test('sanitize: отбрасывает чужие и неприменимые по возрасту категории, ловит неверные баллы', () => {
  const { results, errors } = sanitizeMkfResults('psy', {
    format: 'mkf-1',
    scores: { b117: 2, b310: 3, b1400: 7, d160: '1' },
    goals: [{ id: 'g1', text: '  Цель  ' }, { id: 'bad id!', text: 'x' }, { id: 'g2', text: '' }],
    plannedSessions: '12',
    comment: 'ok'
  }, { kind: 'primary', ageGroup: '4-7' });
  assert.equal(results.scores.b117, undefined, 'b117 не применяется в 4–7');
  assert.equal(results.scores.b310, undefined, 'b310 — категория логопеда');
  assert.equal(results.scores.d160, 1);
  assert.equal(results.plannedSessions, 12);
  assert.deepEqual(results.goals, [{ id: 'g1', text: 'Цель' }]);
  assert.ok(errors.some((e) => e.includes('b 1400')));
  assert.ok(errors.some((e) => e.includes('идентификатор')));
});

test('sanitize повторной: цели берутся из первичной, статус — из ввода', () => {
  const baselineGoals = [{ id: 'g1', text: 'Первая' }, { id: 'g2', text: 'Вторая' }];
  const { results } = sanitizeMkfResults('afk', {
    format: 'mkf-1',
    goals: [{ id: 'g1', text: 'подмена текста', status: 'achieved' }, { id: 'zzz', text: 'лишняя', status: 'not' }],
    plannedSessions: 40
  }, { kind: 'final', ageGroup: '18+', baselineGoals });
  assert.deepEqual(results.goals, [
    { id: 'g1', text: 'Первая', status: 'achieved' },
    { id: 'g2', text: 'Вторая', status: null }
  ]);
  assert.equal(results.plannedSessions, null);
});

test('сдача бланка: все категории, план занятий и цели при затруднениях', () => {
  const empty = { format: 'mkf-1', scores: {}, goals: [], plannedSessions: null };
  const errs = completionErrors('afk', empty, { kind: 'primary', ageGroup: '18+' });
  assert.ok(errs[0].startsWith('Не оценено категорий: 4'));
  const withDifficulty = { format: 'mkf-1', scores: fill('afk', '18+', 2), goals: [], plannedSessions: 0 };
  const errs2 = completionErrors('afk', withDifficulty, { kind: 'primary', ageGroup: '18+' });
  assert.ok(errs2.some((e) => e.includes('хотя бы одно занятие')));
  assert.ok(errs2.some((e) => e.includes('хотя бы одну цель')));
  const ok = { format: 'mkf-1', scores: fill('afk', '18+', 0), goals: [], plannedSessions: 0 };
  assert.deepEqual(completionErrors('afk', ok, { kind: 'primary', ageGroup: '18+' }), []);
  const final = { format: 'mkf-1', scores: fill('afk', '18+', 1), goals: [{ id: 'g', text: 't', status: null }] };
  assert.ok(completionErrors('afk', final, { kind: 'final', ageGroup: '18+' }).some((e) => e.includes('по каждой цели')));
});

test('R: формула b/a×100% и пороги уровней', () => {
  assert.equal(effectLevel(9).points, 0);
  assert.equal(effectLevel(10).label, 'Незначительный');
  assert.equal(effectLevel(54).points, 1);
  assert.equal(effectLevel(55).label, 'Удовлетворительный');
  assert.equal(effectLevel(74).points, 2);
  assert.equal(effectLevel(75).label, 'Высокий');
  assert.equal(effectLevel(100).points, 2);
  const r = rehabEffect({ a: 2, b: 1, c: 0, d: 4 }, { a: 1, b: 1, c: 0, d: 4 });
  assert.equal(r.a, 3);
  assert.equal(r.b, 1);
  assert.equal(r.percent, 33);
  assert.equal(r.points, 1);
  const none = rehabEffect({ a: 0 }, { a: 0 });
  assert.equal(none.a, 0);
  assert.equal(none.percent, null);
  assert.equal(none.points, 0);
});

test('C: все достигнуты — 2, часть или частично — 1, ни одна — 0', () => {
  assert.equal(goalsScore([{ status: 'achieved' }, { status: 'achieved' }]).points, 2);
  assert.equal(goalsScore([{ status: 'achieved' }, { status: 'not' }]).points, 1);
  assert.equal(goalsScore([{ status: 'partial' }]).points, 1);
  assert.equal(goalsScore([{ status: 'not' }, { status: 'not' }]).points, 0);
  assert.equal(goalsScore([]).points, 0);
});

test('P: все мероприятия — 2, одно не оказано — 1, два и больше или занятий меньше плана — 0', () => {
  const base = { primary: true, repeat: true, informing: true, consulting: true, practice: true, sessionsPlanned: 10, sessionsDone: 10 };
  assert.equal(completenessScore(base).points, 2);
  assert.equal(completenessScore({ ...base, informing: false }).points, 1);
  assert.equal(completenessScore({ ...base, informing: false, consulting: false }).points, 0);
  const below = completenessScore({ ...base, sessionsDone: 9 });
  assert.equal(below.belowPlan, true);
  assert.equal(below.points, 0);
});

test('d9202 у театра и инструментов: берётся худший балл', () => {
  const merged = mergeScores([
    { format: 'mkf-1', scores: { d9202: 1 } },
    { format: 'mkf-1', scores: { d9202: 3 } },
    { criteria: { x: 4 } }
  ]);
  assert.deepEqual(merged, { d9202: 3 });
});

test('динамика: снижение балла — улучшение', () => {
  assert.equal(dynamicsOf(3, 1), 'better');
  assert.equal(dynamicsOf(1, 2), 'worse');
  assert.equal(dynamicsOf(2, 2), 'same');
  assert.equal(dynamicsOf(undefined, 2), null);
});

test('K = P + C + R + U, результативен при K ≥ 4', () => {
  const primary = { format: 'mkf-1', scores: fill('afk', '18+', 2), goals: [{ id: 'g1', text: 'x' }], plannedSessions: 8 };
  const repeat = { format: 'mkf-1', scores: fill('afk', '18+', 1), goals: [{ id: 'g1', text: 'x', status: 'achieved' }] };
  const { errors, evaluation } = buildEvaluation({
    primaryResults: [primary],
    repeatResults: [repeat],
    input: { satisfaction: 1, informing: true, consulting: false },
    sessionsDoneAuto: 8
  });
  assert.deepEqual(errors, []);
  assert.equal(evaluation.P.points, 1);
  assert.equal(evaluation.C.points, 2);
  assert.equal(evaluation.R.percent, 100);
  assert.equal(evaluation.R.points, 2);
  assert.equal(evaluation.U.points, 1);
  assert.equal(evaluation.K, 6);
  assert.equal(evaluation.effective, true);

  const low = buildEvaluation({
    primaryResults: [primary],
    repeatResults: [{ ...repeat, scores: fill('afk', '18+', 2), goals: [{ id: 'g1', text: 'x', status: 'not' }] }],
    input: { satisfaction: 0, sessionsDone: 3 },
    sessionsDoneAuto: 8
  }).evaluation;
  assert.equal(low.P.points, 0);
  assert.equal(low.K, 0);
  assert.equal(low.effective, false);

  assert.ok(buildEvaluation({ primaryResults: [primary], repeatResults: [repeat], input: {} }).errors.length);
});

test('прогресс бланка и пустой бланк', () => {
  const empty = emptyMkfResults('8-11');
  assert.equal(isMkfResults(empty), true);
  assert.deepEqual(blockProgress('log', empty, '8-11'), { filled: 0, total: 20 });
  const [c1, c2] = categoriesFor('log', '8-11');
  assert.deepEqual(blockProgress('log', { ...empty, scores: { [c1.code]: 0, [c2.code]: 4, b117: 2 } }, '8-11'), { filled: 2, total: 20 });
  assert.equal(isMkfResults({ criteria: {} }), false);
});

test('протокол МКФ: корректный .docx с таблицами и итогом K', async () => {
  const ageGroup = '12-17';
  const primary = { format: 'mkf-1', ageGroup, scores: fill('psy', ageGroup, 2), goals: [{ id: 'g1', text: 'Снизить тревожность <&>' }], plannedSessions: 10, comment: '' };
  const repeat = { format: 'mkf-1', ageGroup, scores: fill('psy', ageGroup, 1), goals: [{ id: 'g1', text: 'Снизить тревожность <&>', status: 'achieved' }], plannedSessions: null, comment: 'строка 1\nстрока 2' };
  const { evaluation } = buildEvaluation({ primaryResults: [primary], repeatResults: [repeat], input: { satisfaction: 2, informing: true, consulting: true }, sessionsDoneAuto: 10 });
  const session = {
    kind: 'final',
    date: '2026-11-01',
    recipient: { lastName: 'Тестов', firstName: 'Тест', birthDate: '2011-01-01', diagnosis: 'ДЦП' },
    assignments: [
      { direction: { profileKey: 'psy' }, specialist: { fullName: 'Иванова А.' }, blockStatus: 'completed', completedAt: new Date(), results: repeat },
      { direction: { profileKey: 'izo' }, specialist: { fullName: 'Петров П.' }, blockStatus: 'assigned', results: { criteria: { a: 1 } } }
    ],
    conclusion: { summary: 'Итог курса', evaluation, author: { fullName: 'Иванова А.' }, issuedAt: new Date() }
  };
  const baseline = { sessionId: 1, date: '2026-09-01', ageGroup, profiles: { psy: { scores: primary.scores, goals: primary.goals, plannedSessions: 10, results: [primary] } } };
  const buffer = await buildMkfProtocol({ session, ctx: { age: 15, ageGroup, baseline } });
  const zip = new PizZip(buffer);
  const xml = zip.file('word/document.xml').asText();
  assert.ok(xml.includes('Протокол диагностики по МКФ'));
  assert.ok(xml.includes('Повторная (контрольная) диагностика'));
  assert.ok(xml.includes('Снизить тревожность &lt;&amp;&gt;'));
  assert.ok(xml.includes('Курс результативен'));
  assert.ok(xml.includes('прежнем формате'));
  assert.ok(xml.includes('<w:br/>'));
  assert.ok(zip.file('[Content_Types].xml'));
  assert.ok(zip.file('word/styles.xml'));
  assert.equal(protocolFileName(session), 'Протокол_МКФ_повторная_Тестов_01-11-2026.docx');
});
