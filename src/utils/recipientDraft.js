
export const DRAFT_KEY = 'addRecipientDraft';
export const DRAFT_SAVED_AT_KEY = 'addRecipientDraftSavedAt';
export const DRAFT_SERVER_ID_KEY = 'addRecipientDraftServerId';
export const DRAFT_FILES_DB = 'addRecipientDraftFiles';
export const DRAFT_FILES_STORE = 'files';

export const isFilled = (v) => (typeof v === 'string' ? v.trim().length > 0 : !!v);

const str = (v) => (typeof v === 'string' ? v : '');

export const draftPersonFields = (form) => {
  const v = form || {};

  const noRep = v.lrNone === true;
  const foreignDoc = v.rDocType === 'birth' && v.rDocForeign === true;

  const step1 = noRep ? [
    { g: 'Контакт для связи', l: 'Телефон реабилитанта', ok: str(v.rPhone).length === 18, a: '#r-phone' },
  ] : [
    { g: 'ФИО',               l: 'Фамилия',                         ok: isFilled(v.lrLast),               a: '#lr-last'  },
    { g: 'ФИО',               l: 'Имя',                             ok: isFilled(v.lrFirst),              a: '#lr-first' },
    { g: 'ФИО',               l: 'Кем приходится реабилитанту',     ok: isFilled(v.lrRelation),           a: '#lr-rel'   },
    { g: 'ФИО',               l: 'Телефон',                         ok: str(v.lrPhone).length === 18,     a: '#lr-phone' },
    { g: 'Паспорт',           l: 'Серия',                           ok: str(v.lrPassSeries).length === 4, a: '#lp-ser'   },
    { g: 'Паспорт',           l: 'Номер',                           ok: str(v.lrPassNum).length === 6,    a: '#lp-num'   },
    { g: 'Паспорт',           l: 'Дата выдачи',                     ok: isFilled(v.lrPassDate),           a: '#lp-dt'    },
    { g: 'Паспорт',           l: 'Код подразделения',               ok: str(v.lrPassCode).length === 7,   a: '#lp-code'  },
    { g: 'Паспорт',           l: 'Кем выдан',                       ok: isFilled(v.lrPassIssuer),         a: '#lp-iss'   },
    { g: 'Адрес регистрации', l: 'Адрес регистрации представителя', ok: isFilled(v.lrAddress),            a: '#lr-addr'  },
    ...(v.rCapacity === 'incapable'
      ? [{ g: 'Полномочия', l: 'Основание полномочий представителя', ok: isFilled(v.lrBasis), a: '#lr-basis' }]
      : []),
  ];

  const step2 = [
    { g: 'ФИО и дата рождения', l: 'Фамилия',       ok: isFilled(v.rLast),  a: '#r-last'  },
    { g: 'ФИО и дата рождения', l: 'Имя',           ok: isFilled(v.rFirst), a: '#r-first' },
    { g: 'ФИО и дата рождения', l: 'Дата рождения', ok: isFilled(v.rBirth), a: '#r-birth' },
    { g: 'Документ, удостоверяющий личность', l: 'Серия',       ok: foreignDoc || (v.rDocType === 'birth' ? isFilled(v.rDocSeries) : str(v.rDocSeries).length === 4), a: '#rd-ser' },
    { g: 'Документ, удостоверяющий личность', l: 'Номер',       ok: foreignDoc ? isFilled(v.rDocNum) : str(v.rDocNum).length === 6, a: '#rd-num' },
    { g: 'Документ, удостоверяющий личность', l: 'Дата выдачи', ok: isFilled(v.rDocDate),       a: '#rd-dt'  },
    { g: 'Документ, удостоверяющий личность', l: 'Кем выдан',   ok: isFilled(v.rDocIssuer),     a: '#rd-iss' },
    { g: 'Медицинские сведения', l: 'СНИЛС',                                 ok: str(v.rSnils).length === 14,    a: '#r-snils'            },
    { g: 'Медицинские сведения', l: 'Группа инвалидности',                   ok: isFilled(v.rInvalidity),        a: '#r-invalidity'       },
    { g: 'Медицинские сведения', l: 'Целевая реабилитационная группа (ЦРГ)', ok: isFilled(v.rCrg),               a: '#r-crg-trigger'      },
    ...(isFilled(v.rCrg) && Array.isArray(v.rCrgExtra) ? v.rCrgExtra : []).map((x, i) => (
      { g: 'Медицинские сведения', l: `Дополнительная ЦРГ ${i + 1}`, ok: isFilled(x?.crg), a: `#r-crgx-${i}` }
    )),
    { g: 'Медицинские сведения', l: 'Нозология',                             ok: (v.rNosology || []).length > 0, a: '#r-nosology-trigger' },
    { g: 'Адрес регистрации', l: 'Адрес регистрации', ok: isFilled(v.rAddrReg), a: '#r-reg' },
  ];
  if (!v.rAddrSame) {
    step2.push({ g: 'Фактическое проживание', l: 'Адрес фактического места проживания', ok: isFilled(v.rAddrFact), a: '#r-fact' });
  }

  return [step1, step2];
};

export const PERSON_STEP_LABELS = ['Законный представитель', 'Данные реабилитанта'];

export const draftStore = (userId) => {
  const suffix = userId == null ? null : `:${userId}`;
  return {
    form: suffix ? DRAFT_KEY + suffix : DRAFT_KEY,
    savedAt: suffix ? DRAFT_SAVED_AT_KEY + suffix : DRAFT_SAVED_AT_KEY,
    serverId: suffix ? DRAFT_SERVER_ID_KEY + suffix : DRAFT_SERVER_ID_KEY,
    filesDb: suffix ? DRAFT_FILES_DB + suffix : DRAFT_FILES_DB
  };
};

export const LEGACY_DRAFT_STORE = draftStore(null);

export const readDraft = (store) => {
  try {
    const raw = localStorage.getItem(store.form);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    return saved && typeof saved === 'object' ? saved : null;
  } catch (e) {
    return null;
  }
};

export const touchDraftSavedAt = (store) => {
  try { localStorage.setItem(store.savedAt, new Date().toISOString()); } catch (e) {}
};

export const readDraftServerId = (store) => {
  try {
    const n = parseInt(localStorage.getItem(store.serverId), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (e) {
    return null;
  }
};

export const rememberDraftServerId = (store, id) => {
  try { localStorage.setItem(store.serverId, String(id)); } catch (e) {}
};

export const forgetDraftServerId = (store) => {
  try { localStorage.removeItem(store.serverId); } catch (e) {}
};

export const forgetLocalDraft = (store) => {
  try {
    localStorage.removeItem(store.form);
    localStorage.removeItem(store.savedAt);
    localStorage.removeItem(store.serverId);
  } catch (e) {}
};

export const summarizeDraft = (draft, fileCount = 0) => {
  if (!draft) return null;

  const steps = draftPersonFields(draft).map((list, i) => {
    const missing = list.filter((x) => !x.ok);
    return {
      step: i + 1,
      label: PERSON_STEP_LABELS[i],
      total: list.length,
      done: list.length - missing.length,
      missing
    };
  });

  const total = steps.reduce((n, s) => n + s.total, 0);
  const done = steps.reduce((n, s) => n + s.done, 0);
  if (!done && !fileCount) return null;

  const name = [draft.rLast, draft.rFirst, draft.rMid].filter(isFilled).join(' ').trim();
  const repName = [draft.lrLast, draft.lrFirst].filter(isFilled).join(' ').trim();

  return {
    name,
    repName,
    fileCount,
    done,
    total,
    pct: total ? Math.round((done / total) * 100) : 0,
    steps: steps.filter((s) => s.missing.length > 0),
    complete: done === total
  };
};
