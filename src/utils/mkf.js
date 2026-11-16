import { ageAt } from './consentRules.js';

export const MKF_FORMAT = 'mkf-1';

export const MKF_SCALE = [
  { value: 0, label: 'Нет затруднений', short: 'Нет', range: '0–4%' },
  { value: 1, label: 'Лёгкие затруднения', short: 'Лёгкие', range: '5–24%' },
  { value: 2, label: 'Умеренные затруднения', short: 'Умеренные', range: '25–49%' },
  { value: 3, label: 'Тяжёлые затруднения', short: 'Тяжёлые', range: '50–95%' },
  { value: 4, label: 'Абсолютные затруднения', short: 'Абсолютные', range: '96–100%' }
];

export const AGE_GROUPS = [
  { key: '4-7', label: '4–7 лет' },
  { key: '8-11', label: '8–11 лет' },
  { key: '12-17', label: '12–17 лет' },
  { key: '18+', label: '18 лет и старше' }
];

export const MKF_SECTIONS = [
  { key: 'psy', title: 'Психолог', profiles: ['psy'] },
  { key: 'log', title: 'Логопед', profiles: ['log'] },
  { key: 'afk', title: 'АФК', profiles: ['afk'] },
  { key: 'creative', title: 'Творческая диагностика', profiles: ['vocal', 'theatre', 'instrument', 'izo'] }
];

export const PROFILE_LABELS = {
  psy: 'Психолог',
  log: 'Логопед',
  afk: 'АФК',
  izo: 'ИЗО',
  vocal: 'Вокал',
  instrument: 'Инструменты',
  theatre: 'Театр'
};

export const PROFILE_TITLES = {
  psy: 'Психологическая диагностика',
  log: 'Логопедическая диагностика',
  afk: 'Адаптивная физкультура (АФК)',
  izo: 'Художественное направление (ИЗО)',
  vocal: 'Вокальное направление',
  instrument: 'Инструментальное направление',
  theatre: 'Театральное направление'
};

export const KIND_LABELS = { primary: 'Первичная', interim: 'Промежуточная', final: 'Повторная' };

export const KIND_TITLES = {
  primary: 'Первичная (входящая) диагностика',
  interim: 'Промежуточная диагностика',
  final: 'Повторная (контрольная) диагностика'
};

export const GOAL_STATUSES = [
  { value: 'achieved', label: 'Достигнута' },
  { value: 'partial', label: 'Достигнута частично' },
  { value: 'not', label: 'Не достигнута' }
];

export const EFFECT_LEVELS = [
  { min: 0, max: 9, label: 'Отсутствует', points: 0 },
  { min: 10, max: 54, label: 'Незначительный', points: 1 },
  { min: 55, max: 74, label: 'Удовлетворительный', points: 2 },
  { min: 75, max: 100, label: 'Высокий', points: 2 }
];

export const SERVICE_ACTIVITIES = [
  { key: 'primary', label: 'Первичная диагностика' },
  { key: 'repeat', label: 'Повторная диагностика' },
  { key: 'informing', label: 'Информирование' },
  { key: 'consulting', label: 'Консультирование' },
  { key: 'practice', label: 'Практические занятия' }
];

export const SATISFACTION_LEVELS = [
  { value: 2, label: 'Полностью удовлетворён', hint: 'Ожидания полностью совпали с результатами' },
  { value: 1, label: 'Частично удовлетворён', hint: 'Ожидания частично совпали с результатами' },
  { value: 0, label: 'Не удовлетворён', hint: 'Ожидания совсем не совпали с результатами' }
];

export const EFFECTIVE_THRESHOLD = 4;
export const MAX_GOALS = 15;
export const MAX_GOAL_LENGTH = 500;
export const MAX_COMMENT_LENGTH = 4000;
export const MAX_PLANNED_SESSIONS = 500;

const GROUPS = [
  { code: 'b140', section: 'psy', title: 'Функции внимания' },
  { code: 'b144', section: 'psy', title: 'Функции памяти' },
  { code: 'b152', section: 'psy', title: 'Функции эмоций' },
  { code: 'b156', section: 'psy', title: 'Функции восприятия' },
  { code: 'd710', section: 'psy', title: 'Базисные межличностные взаимодействия' },
  { code: 'd740', section: 'psy', title: 'Формальные отношения' },
  { code: 'd750', section: 'psy', title: 'Неформальные социальные отношения' },
  { code: 'b310', section: 'log', title: 'Функции голоса' },
  { code: 'b330', section: 'log', title: 'Функции беглости и ритма речи' },
  { code: 'd350', section: 'log', title: 'Разговор' },
  { code: 'd360', section: 'log', title: 'Использование средств связи и техник общения' },
  { code: 'b147', section: 'afk', title: 'Психомоторные функции' },
  { code: 'd920', section: 'afk', title: 'Отдых и досуг' },
  { code: 'b340', section: 'creative', title: 'Альтернативные голосовые функции' },
  { code: 'd920', section: 'creative', title: 'Отдых и досуг' }
];

const ITEMS = [
  { code: 'b117', section: 'psy', ages: '0111', title: 'Интеллектуальные функции' },
  { code: 'b130', section: 'psy', ages: '0111', title: 'Волевые и побудительные функции' },
  { code: 'b1400', section: 'psy', group: 'b140', ages: '1111', title: 'Устойчивость внимания' },
  { code: 'b1440', section: 'psy', group: 'b144', ages: '1111', title: 'Кратковременная память' },
  { code: 'b1520', section: 'psy', group: 'b152', ages: '1111', title: 'Адекватность эмоций' },
  { code: 'b1521', section: 'psy', group: 'b152', ages: '1111', title: 'Регуляция эмоций' },
  { code: 'b1560', section: 'psy', group: 'b156', ages: '1111', title: 'Слуховое восприятие' },
  { code: 'b1561', section: 'psy', group: 'b156', ages: '1111', title: 'Зрительное восприятие' },
  { code: 'b1564', section: 'psy', group: 'b156', ages: '1111', title: 'Тактильное восприятие' },
  { code: 'b1565', section: 'psy', group: 'b156', ages: '1111', title: 'Визуально пространственное восприятие' },
  { code: 'b160', section: 'psy', ages: '1111', title: 'Функции мышления' },
  { code: 'd160', section: 'psy', ages: '1111', title: 'Концентрация внимания' },
  { code: 'd163', section: 'psy', ages: '1111', title: 'Мышление' },
  { code: 'd240', section: 'psy', ages: '0001', title: 'Преодоление стресса и других психологических нагрузок' },
  { code: 'd7100', section: 'psy', group: 'd710', ages: '1111', title: 'Уважение и сердечность в отношениях' },
  { code: 'd7101', section: 'psy', group: 'd710', ages: '1111', title: 'Положительное восприятие отношений' },
  { code: 'd730', section: 'psy', ages: '1111', title: 'Отношения с незнакомыми людьми' },
  { code: 'd7400', section: 'psy', group: 'd740', ages: '1111', title: 'Отношения с людьми, обладающими властью и авторитетом', hint: 'Например, воспитатель, учитель' },
  { code: 'd7402', section: 'psy', group: 'd740', ages: '1111', title: 'Отношения с равными по положению индивидами' },
  { code: 'd7502', section: 'psy', group: 'd750', ages: '1111', title: 'Неформальные отношения со знакомыми' },
  { code: 'd7504', section: 'psy', group: 'd750', ages: '1111', title: 'Неформальные отношения с равными индивидами' },
  { code: 'd815', section: 'psy', ages: '1000', title: 'Дошкольное образование' },
  { code: 'd820', section: 'psy', ages: '0111', title: 'Школьное образование' },
  { code: 'd825', section: 'psy', ages: '0011', title: 'Профессиональное обучение' },
  { code: 'd830', section: 'psy', ages: '0001', title: 'Высшее образование' },
  { code: 'b3100', section: 'log', group: 'b310', ages: '1111', title: 'Голосообразование' },
  { code: 'b3101', section: 'log', group: 'b310', ages: '1111', title: 'Качество голоса' },
  { code: 'b320', section: 'log', ages: '1111', title: 'Функции артикуляции' },
  { code: 'b3300', section: 'log', group: 'b330', ages: '1111', title: 'Беглость речи' },
  { code: 'b3301', section: 'log', group: 'b330', ages: '1111', title: 'Ритм речи' },
  { code: 'b3302', section: 'log', group: 'b330', ages: '1111', title: 'Скорость речи' },
  { code: 'b3303', section: 'log', group: 'b330', ages: '1111', title: 'Мелодичность речи' },
  { code: 'd140', section: 'log', ages: '0111', title: 'Усвоение навыков чтения' },
  { code: 'd145', section: 'log', ages: '0111', title: 'Усвоение навыков письма' },
  { code: 'd166', section: 'log', ages: '0111', title: 'Чтение' },
  { code: 'd170', section: 'log', ages: '0111', title: 'Письмо' },
  { code: 'd310', section: 'log', ages: '1111', title: 'Восприятие устных сообщений при общении' },
  { code: 'd315', section: 'log', ages: '1111', title: 'Восприятие сообщений при невербальном способе общения' },
  { code: 'd330', section: 'log', ages: '1111', title: 'Речь' },
  { code: 'd335', section: 'log', ages: '1111', title: 'Составление и изложение сообщений в невербальной форме' },
  { code: 'd3500', section: 'log', group: 'd350', ages: '1111', title: 'Начало разговора' },
  { code: 'd3501', section: 'log', group: 'd350', ages: '0111', title: 'Поддержание разговора' },
  { code: 'd3502', section: 'log', group: 'd350', ages: '0111', title: 'Завершение разговора (диалога)' },
  { code: 'd3600', section: 'log', group: 'd360', ages: '0111', title: 'Использование телекоммуникационных устройств' },
  { code: 'd3602', section: 'log', group: 'd360', ages: '1111', title: 'Использование техник общения', hint: 'Например, чтение по губам' },
  { code: 'b1471', section: 'afk', group: 'b147', ages: '1111', title: 'Качество психомоторных функций', hint: 'Умственные функции, обеспечивающие должную последовательность и определенные свойства невербального поведения и его субкомпонентов, таких как координация руки и глаза или походка' },
  { code: 'd435', section: 'afk', ages: '1111', title: 'Перемещение объектов ногами', hint: 'Выполнение координированных действий с целью перемещения объектов ногами и стопами, например, удар ногой по мячу или толкание педалей на велосипеде. Включено: толкание ногами; удар ногой' },
  { code: 'd445', section: 'afk', ages: '1111', title: 'Использование кисти и руки', hint: 'Выполнение координированных действий при перемещении и манипулировании объектами с использованием кистей и рук, например, как при повороте дверных ручек, подбрасывании или ловле предметов. Включено: притягивание и отталкивание объектов; протягивание рук; вращение или сгибание в кистях или руках; бросок; хватание' },
  { code: 'd9201', section: 'afk', group: 'd920', ages: '1111', title: 'Спортивные состязания', hint: 'Включение в неофициально или официально организованные игры или состязания на соревновательной основе, как в одиночку, так и в команде, например, в кегельбан, гимнастику или футбол' },
  { code: 'b3400', section: 'creative', group: 'b340', ages: '1111', profiles: ['vocal'], title: 'Воспроизведение нот', hint: 'Вокальные функции воспроизведения музыкальных звуков. Включено: поддержание, модуляция и окончание воспроизведения одиночных и связанных вокализ с вариациями по высоте, например, при пении, гудении и песнопении' },
  { code: 'd130', section: 'creative', ages: '1111', profiles: ['theatre'], title: 'Копирование', hint: 'Имитирование или подражание, как основной компонент обучения, например, копирование жеста, звука или буквы алфавита' },
  { code: 'd135', section: 'creative', ages: '1111', profiles: ['theatre'], title: 'Повторение', hint: 'Повторение в определенной последовательности как основной компонент обучения, например, счет десятками или декламация стихотворных произведений' },
  { code: 'd9202', section: 'creative', group: 'd920', ages: '1111', profiles: ['theatre', 'instrument'], title: 'Искусство и культура', hint: 'Включение или занятие искусством и культурной жизнью, например, посещение театра, кино, музеев или художественных галерей; игра в спектаклях, чтение художественной литературы или игра на музыкальных инструментах' },
  { code: 'd9203', section: 'creative', group: 'd920', ages: '1111', profiles: ['izo'], title: 'Рукоделие', hint: 'Производство изделий кустарного промысла, например, лепка глиняной посуды или вязание' }
];

const AGE_INDEX = Object.fromEntries(AGE_GROUPS.map((g, i) => [g.key, i]));
const SECTION_OF_PROFILE = Object.fromEntries(MKF_SECTIONS.flatMap((s) => s.profiles.map((p) => [p, s.key])));

export const MKF_GROUPS = GROUPS;

export const MKF_CATEGORIES = ITEMS.map((item) => ({
  ...item,
  ages: [...item.ages].map((c) => c === '1'),
  profiles: item.profiles || MKF_SECTIONS.find((s) => s.key === item.section).profiles,
  hint: item.hint || null,
  group: item.group || null
}));

const BY_CODE = new Map(MKF_CATEGORIES.map((c) => [c.code, c]));
const GROUP_TITLE = new Map(GROUPS.map((g) => [`${g.section}:${g.code}`, g.title]));

export const categoryByCode = (code) => BY_CODE.get(code) || null;
export const formatCode = (code) => String(code || '').replace(/^([bd])(\d)/, '$1 $2');
export const profileLabel = (profileKey) => PROFILE_LABELS[profileKey] || 'Специалист';
export const sectionOfProfile = (profileKey) => SECTION_OF_PROFILE[profileKey] || null;
export const scaleLabel = (value) => MKF_SCALE.find((s) => s.value === Number(value))?.label || '';
export const ageGroupLabel = (key) => AGE_GROUPS.find((g) => g.key === key)?.label || '';

export function ageGroupOf(age) {
  const n = Number(age);
  if (age === null || age === undefined || age === '' || !Number.isFinite(n)) return null;
  if (n < 8) return '4-7';
  if (n < 12) return '8-11';
  if (n < 18) return '12-17';
  return '18+';
}

export const ageGroupAt = (birthDate, at) => ageGroupOf(ageAt(birthDate, at || new Date()));

export const appliesToAge = (category, ageGroup) =>
  !ageGroup || !(ageGroup in AGE_INDEX) ? true : category.ages[AGE_INDEX[ageGroup]];

export function categoriesFor(profileKey, ageGroup) {
  return MKF_CATEGORIES.filter((c) => c.profiles.includes(profileKey) && appliesToAge(c, ageGroup));
}

export function sheetRows(profileKey, ageGroup) {
  const rows = [];
  let lastGroup = null;
  for (const c of categoriesFor(profileKey, ageGroup)) {
    if (c.group && c.group !== lastGroup) {
      rows.push({ type: 'group', code: c.group, title: GROUP_TITLE.get(`${c.section}:${c.group}`) || '' });
    }
    lastGroup = c.group;
    rows.push({ type: 'item', ...c });
  }
  return rows;
}

export const ageGroupTotals = () =>
  Object.fromEntries(AGE_GROUPS.map((g) => [g.key, MKF_CATEGORIES.filter((c) => appliesToAge(c, g.key)).length]));

export const isMkfResults = (results) => !!results && typeof results === 'object' && results.format === MKF_FORMAT;

export const emptyMkfResults = (ageGroup = null) => ({
  format: MKF_FORMAT,
  ageGroup,
  scores: {},
  goals: [],
  plannedSessions: null,
  comment: ''
});

const isScore = (v) => Number.isInteger(v) && v >= 0 && v <= 4;
const GOAL_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

export function sanitizeMkfResults(profileKey, input, { kind = 'primary', ageGroup = null, baselineGoals = [] } = {}) {
  const errors = [];
  const src = input && typeof input === 'object' ? input : {};
  const allowed = new Set(categoriesFor(profileKey, ageGroup).map((c) => c.code));

  const scores = {};
  const rawScores = src.scores && typeof src.scores === 'object' && !Array.isArray(src.scores) ? src.scores : {};
  for (const [code, raw] of Object.entries(rawScores)) {
    if (!allowed.has(code) || raw === null || raw === undefined || raw === '') continue;
    const v = Number(raw);
    if (!isScore(v)) {
      errors.push(`${formatCode(code)}: оценка должна быть от 0 до 4`);
      continue;
    }
    scores[code] = v;
  }

  let goals = [];
  const rawGoals = Array.isArray(src.goals) ? src.goals : [];
  if (kind === 'primary') {
    if (rawGoals.length > MAX_GOALS) errors.push(`Целей не может быть больше ${MAX_GOALS}`);
    const seen = new Set();
    for (const g of rawGoals.slice(0, MAX_GOALS)) {
      const id = String(g?.id || '');
      const text = String(g?.text ?? '').trim();
      if (!text) continue;
      if (!GOAL_ID_RE.test(id) || seen.has(id)) {
        errors.push('Некорректный идентификатор цели');
        continue;
      }
      if (text.length > MAX_GOAL_LENGTH) {
        errors.push(`Цель длиннее ${MAX_GOAL_LENGTH} символов`);
        continue;
      }
      seen.add(id);
      goals.push({ id, text });
    }
  } else if (kind === 'final') {
    const statusById = new Map(
      rawGoals.filter((g) => g && GOAL_STATUSES.some((s) => s.value === g.status)).map((g) => [String(g.id), g.status])
    );
    goals = baselineGoals.map((g) => ({ id: g.id, text: g.text, status: statusById.get(g.id) || null }));
  }

  let plannedSessions = null;
  if (kind === 'primary' && src.plannedSessions !== null && src.plannedSessions !== undefined && src.plannedSessions !== '') {
    const n = Number(src.plannedSessions);
    if (!Number.isInteger(n) || n < 0 || n > MAX_PLANNED_SESSIONS) {
      errors.push(`Количество занятий — целое число от 0 до ${MAX_PLANNED_SESSIONS}`);
    } else {
      plannedSessions = n;
    }
  }

  const comment = String(src.comment ?? '').trim();
  if (comment.length > MAX_COMMENT_LENGTH) errors.push(`Комментарий длиннее ${MAX_COMMENT_LENGTH} символов`);

  return {
    results: {
      format: MKF_FORMAT,
      ageGroup,
      scores,
      goals,
      plannedSessions,
      comment: comment.slice(0, MAX_COMMENT_LENGTH)
    },
    errors
  };
}

export function blockProgress(profileKey, results, ageGroup) {
  const cats = categoriesFor(profileKey, ageGroup ?? results?.ageGroup ?? null);
  const scores = isMkfResults(results) ? results.scores || {} : {};
  return { filled: cats.filter((c) => isScore(scores[c.code])).length, total: cats.length };
}

export function completionErrors(profileKey, results, { kind = 'primary', ageGroup = null } = {}) {
  const errors = [];
  const scores = results?.scores || {};
  const missing = categoriesFor(profileKey, ageGroup).filter((c) => !isScore(scores[c.code]));
  if (missing.length) {
    const list = missing.slice(0, 5).map((c) => formatCode(c.code)).join(', ');
    errors.push(`Не оценено категорий: ${missing.length} (${list}${missing.length > 5 ? ', …' : ''})`);
  }
  if (kind === 'primary') {
    const hasDifficulties = Object.values(scores).some((v) => v >= 1);
    if (results?.plannedSessions === null || results?.plannedSessions === undefined) {
      errors.push('Укажите, сколько занятий планируется на курс');
    } else if (hasDifficulties && results.plannedSessions < 1) {
      errors.push('Есть затруднения — запланируйте хотя бы одно занятие');
    }
    if (hasDifficulties && !(results?.goals || []).length) {
      errors.push('Сформулируйте хотя бы одну цель на курс');
    }
  }
  if (kind === 'final') {
    const open = (results?.goals || []).filter((g) => !g.status);
    if (open.length) errors.push(`Отметьте результат по каждой цели курса: не отмечено ${open.length}`);
  }
  return errors;
}

export function mergeScores(resultsList) {
  const merged = {};
  for (const r of resultsList || []) {
    if (!isMkfResults(r)) continue;
    for (const [code, v] of Object.entries(r.scores || {})) {
      if (!isScore(v)) continue;
      merged[code] = merged[code] === undefined ? v : Math.max(merged[code], v);
    }
  }
  return merged;
}

export function dynamicsOf(before, after) {
  if (!isScore(before) || !isScore(after)) return null;
  if (after < before) return 'better';
  if (after > before) return 'worse';
  return 'same';
}

export const effectLevel = (percent) =>
  percent === null || percent === undefined ? null : EFFECT_LEVELS.find((l) => percent >= l.min && percent <= l.max) || EFFECT_LEVELS.at(-1);

export function rehabEffect(primaryScores, repeatScores) {
  const counted = Object.entries(primaryScores || {}).filter(([, v]) => isScore(v) && v >= 1).map(([code]) => code);
  const improved = counted.filter((code) => isScore(repeatScores?.[code]) && repeatScores[code] < primaryScores[code]);
  const a = counted.length;
  const b = improved.length;
  const percent = a ? Math.round((b / a) * 100) : null;
  const level = effectLevel(percent);
  return { a, b, percent, level: level?.label || null, points: level ? level.points : 0, improved };
}

export function goalsScore(goals) {
  const list = Array.isArray(goals) ? goals : [];
  const total = list.length;
  const achieved = list.filter((g) => g.status === 'achieved').length;
  const partial = list.filter((g) => g.status === 'partial').length;
  const not = list.filter((g) => g.status === 'not').length;
  let points = 0;
  if (total && achieved === total) points = 2;
  else if (total && (achieved || partial)) points = 1;
  return { total, achieved, partial, not, points };
}

export function completenessScore(input = {}) {
  const planned = Number.isInteger(input.sessionsPlanned) ? input.sessionsPlanned : 0;
  const done = Number.isInteger(input.sessionsDone) ? input.sessionsDone : 0;
  const belowPlan = planned > 0 && done < planned;
  const flags = {
    primary: input.primary !== false,
    repeat: input.repeat !== false,
    informing: input.informing === true,
    consulting: input.consulting === true,
    practice: input.practice !== false && !belowPlan
  };
  const missing = SERVICE_ACTIVITIES.filter((a) => !flags[a.key]).map((a) => a.key);
  let points = 0;
  if (!belowPlan && missing.length === 0) points = 2;
  else if (!belowPlan && missing.length === 1) points = 1;
  return { flags, missing, belowPlan, sessionsPlanned: planned, sessionsDone: done, points };
}

export function buildEvaluation({ primaryResults = [], repeatResults = [], input = {}, sessionsDoneAuto = 0 } = {}) {
  const errors = [];
  const satisfaction = Number(input.satisfaction);
  if (![0, 1, 2].includes(satisfaction) || input.satisfaction === null || input.satisfaction === '') {
    errors.push('Укажите удовлетворённость результатами (U)');
  }
  let sessionsDone = sessionsDoneAuto;
  if (input.sessionsDone !== undefined && input.sessionsDone !== null && input.sessionsDone !== '') {
    const n = Number(input.sessionsDone);
    if (!Number.isInteger(n) || n < 0 || n > 5000) errors.push('Проведено занятий — целое число от 0');
    else sessionsDone = n;
  }
  const sessionsPlanned = primaryResults
    .filter(isMkfResults)
    .reduce((sum, r) => sum + (Number.isInteger(r.plannedSessions) ? r.plannedSessions : 0), 0);

  const P = completenessScore({
    primary: true,
    repeat: true,
    informing: input.informing === true,
    consulting: input.consulting === true,
    practice: input.practice !== false,
    sessionsPlanned,
    sessionsDone
  });
  const goalById = new Map();
  for (const g of repeatResults.filter(isMkfResults).flatMap((r) => r.goals || [])) {
    if (!goalById.has(g.id) || g.status) goalById.set(g.id, g);
  }
  const goals = [...goalById.values()];
  const C ={ ...goalsScore(goals), goals: goals.map((g) => ({ id: g.id, text: g.text, status: g.status || null })) };
  const R = rehabEffect(mergeScores(primaryResults), mergeScores(repeatResults));
  const U = { points: [0, 1, 2].includes(satisfaction) ? satisfaction : 0 };
  const K = P.points + C.points + R.points + U.points;
  return {
    errors,
    evaluation: {
      version: MKF_FORMAT,
      P,
      C,
      R,
      U,
      K,
      effective: K >= EFFECTIVE_THRESHOLD,
      sessionsDoneAuto
    }
  };
}
