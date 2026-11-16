import PizZip from 'pizzip';
import {
  MKF_SCALE, MKF_SECTIONS, PROFILE_TITLES, KIND_TITLES, GOAL_STATUSES, SERVICE_ACTIVITIES,
  SATISFACTION_LEVELS, EFFECTIVE_THRESHOLD, sheetRows, formatCode, isMkfResults, dynamicsOf,
  rehabEffect, buildEvaluation, ageGroupLabel, profileLabel
} from '../src/utils/mkf.js';

const PAGE_WIDTH = 11906;
const PAGE_HEIGHT = 16838;
const MARGIN = 1134;
const TEXT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const VERDICT_LABELS = {
  recommended: 'Рекомендован — зачислить на программу реабилитации',
  trial: 'Пробные занятия (2 недели)',
  rejected: 'Не рекомендован'
};

const DYNAMICS_LABELS = { better: 'Улучшение', worse: 'Ухудшение', same: 'Без изменений' };

const PROFILE_ORDER = MKF_SECTIONS.flatMap((s) => s.profiles);

const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

const ruDate = (value) => {
  const m = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  const d = value instanceof Date ? value : null;
  return d && !Number.isNaN(d.getTime())
    ? `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`
    : '';
};

const personName = (p) => [p?.lastName, p?.firstName, p?.middleName].map((x) => String(x || '').trim()).filter(Boolean).join(' ');

function run(text, { bold = false, italic = false, size = null, color = null } = {}) {
  const props = [
    bold ? '<w:b/>' : '',
    italic ? '<w:i/>' : '',
    color ? `<w:color w:val="${color}"/>` : '',
    size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : ''
  ].join('');
  const lines = String(text ?? '').split(/\r?\n/);
  const body = lines
    .map((line, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${esc(line)}</w:t>`)
    .join('');
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${body}</w:r>`;
}

function para(content, { style = null, align = null, after = null, before = null, keepNext = false } = {}) {
  const runs = Array.isArray(content) ? content.join('') : (typeof content === 'string' && content.startsWith('<w:r') ? content : run(content));
  const props = [
    style ? `<w:pStyle w:val="${style}"/>` : '',
    keepNext ? '<w:keepNext/>' : '',
    after !== null || before !== null ? `<w:spacing${before !== null ? ` w:before="${before}"` : ''}${after !== null ? ` w:after="${after}"` : ''}/>` : '',
    align ? `<w:jc w:val="${align}"/>` : ''
  ].join('');
  return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${runs}</w:p>`;
}

function cell(content, width, { shade = null, span = 1, align = null, bold = false, size = null, vAlign = 'center' } = {}) {
  const paras = (Array.isArray(content) ? content : [content])
    .map((c) => (typeof c === 'string' && c.startsWith('<w:p') ? c : para(run(c, { bold, size }), { align, after: 0 })))
    .join('');
  const props = [
    `<w:tcW w:w="${width}" w:type="dxa"/>`,
    span > 1 ? `<w:gridSpan w:val="${span}"/>` : '',
    shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${shade}"/>` : '',
    `<w:vAlign w:val="${vAlign}"/>`
  ].join('');
  return `<w:tc><w:tcPr>${props}</w:tcPr>${paras || para('', { after: 0 })}</w:tc>`;
}

function row(cells, { header = false, cantSplit = true } = {}) {
  const props = [header ? '<w:tblHeader/>' : '', cantSplit ? '<w:cantSplit/>' : ''].join('');
  return `<w:tr>${props ? `<w:trPr>${props}</w:trPr>` : ''}${cells.join('')}</w:tr>`;
}

function table(widths, rows) {
  const total = widths.reduce((a, b) => a + b, 0);
  const border = (side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="8C8C8C"/>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders>` +
    `<w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar>` +
    `</w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>` +
    para('', { after: 120 });
}

function infoTable(pairs) {
  const widths = [3000, TEXT_WIDTH - 3000];
  return table(widths, pairs.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => row([
    cell(k, widths[0], { shade: 'F2F2F2', bold: true }),
    cell(String(v), widths[1])
  ])));
}

function scoreCell(value, width) {
  const scale = MKF_SCALE.find((s) => s.value === value);
  if (!scale) return cell('—', width, { align: 'center' });
  return cell([
    para(run(String(value), { bold: true }), { align: 'center', after: 0 }),
    para(run(scale.short, { size: 16, color: '595959' }), { align: 'center', after: 0 })
  ], width);
}

function scaleLegend() {
  const widths = [900, 4200, TEXT_WIDTH - 5100];
  return table(widths, [
    row([cell('Балл', widths[0], { shade: 'D9E2F3', bold: true, align: 'center' }), cell('Степень затруднений', widths[1], { shade: 'D9E2F3', bold: true }), cell('Выраженность', widths[2], { shade: 'D9E2F3', bold: true })], { header: true }),
    ...MKF_SCALE.map((s) => row([
      cell(String(s.value), widths[0], { align: 'center', bold: true }),
      cell(s.label, widths[1]),
      cell(s.range, widths[2])
    ]))
  ]);
}

function categoriesTable(profileKey, ageGroup, scores, baselineScores) {
  const repeat = !!baselineScores;
  const widths = repeat ? [1050, TEXT_WIDTH - 1050 - 1450 - 1450 - 1400, 1450, 1450, 1400] : [1050, TEXT_WIDTH - 1050 - 1500, 1500];
  const head = repeat
    ? ['Код', 'Категория МКФ', 'Первичная', 'Текущая', 'Динамика']
    : ['Код', 'Категория МКФ', 'Оценка'];
  const rows = [row(head.map((h, i) => cell(h, widths[i], { shade: 'D9E2F3', bold: true, align: i >= 2 ? 'center' : null })), { header: true })];
  for (const r of sheetRows(profileKey, ageGroup)) {
    if (r.type === 'group') {
      rows.push(row([cell([para([run(formatCode(r.code) + '  ', { bold: true }), run(r.title, { bold: true })], { after: 0, keepNext: true })], TEXT_WIDTH, { shade: 'F2F2F2', span: widths.length })]));
      continue;
    }
    const title = [para(run(r.title), { after: 0 })];
    if (r.hint) title.push(para(run(r.hint, { size: 16, italic: true, color: '595959' }), { after: 0 }));
    const cells = [cell(formatCode(r.code), widths[0]), cell(title, widths[1])];
    if (repeat) {
      cells.push(scoreCell(baselineScores[r.code], widths[2]));
      cells.push(scoreCell(scores[r.code], widths[3]));
      const d = dynamicsOf(baselineScores[r.code], scores[r.code]);
      cells.push(cell(d ? DYNAMICS_LABELS[d] : '—', widths[4], { align: 'center', bold: d === 'better' }));
    } else {
      cells.push(scoreCell(scores[r.code], widths[2]));
    }
    rows.push(row(cells));
  }
  return table(widths, rows);
}

function goalsBlock(kind, results, baselineProfile) {
  const out = [];
  if (kind === 'primary') {
    const goals = results.goals || [];
    out.push(para(run('Цели на курс', { bold: true }), { after: 60, keepNext: true }));
    if (!goals.length) out.push(para(run('Цели не поставлены — затруднений не выявлено', { italic: true }), { after: 60 }));
    goals.forEach((g, i) => out.push(para(run(`${i + 1}. ${g.text}`), { after: 40 })));
    out.push(para([run('Запланировано занятий на курс: ', { bold: true }), run(Number.isInteger(results.plannedSessions) ? String(results.plannedSessions) : '—')], { before: 80, after: 120 }));
  } else if (kind === 'final') {
    const goals = results.goals || [];
    out.push(para(run('Достижение целей курса', { bold: true }), { after: 60, keepNext: true }));
    if (!goals.length) {
      out.push(para(run('На первичной диагностике цели по этому направлению не ставились', { italic: true }), { after: 120 }));
    } else {
      const widths = [600, TEXT_WIDTH - 600 - 2600, 2600];
      out.push(table(widths, [
        row(['№', 'Цель', 'Результат'].map((h, i) => cell(h, widths[i], { shade: 'D9E2F3', bold: true })), { header: true }),
        ...goals.map((g, i) => row([
          cell(String(i + 1), widths[0], { align: 'center' }),
          cell(g.text, widths[1]),
          cell(GOAL_STATUSES.find((s) => s.value === g.status)?.label || 'Не отмечено', widths[2])
        ]))
      ]));
    }
    if (baselineProfile && Number.isInteger(baselineProfile.plannedSessions)) {
      out.push(para([run('Было запланировано занятий: ', { bold: true }), run(String(baselineProfile.plannedSessions))], { after: 120 }));
    }
  }
  return out.join('');
}

function blockSection(block, kind, ctx) {
  const pk = block.direction?.profileKey;
  const out = [];
  out.push(para(PROFILE_TITLES[pk] || block.direction?.name || profileLabel(pk), { style: 'Heading2', keepNext: true }));
  const meta = [`Специалист: ${block.specialist?.fullName || '—'}`];
  if (block.completedAt) meta.push(`бланк сдан ${ruDate(block.completedAt)}`);
  else meta.push('бланк не сдан');
  out.push(para(run(meta.join(', '), { color: '404040' }), { after: 120, keepNext: true }));

  if (!block.results) {
    out.push(para(run('Бланк ещё не заполнялся', { italic: true }), { after: 200 }));
    return out.join('');
  }
  if (!isMkfResults(block.results)) {
    out.push(para(run('Бланк заполнен в прежнем формате (до перехода на МКФ) и в протокол не включён', { italic: true }), { after: 200 }));
    return out.join('');
  }
  const results = block.results;
  const ageGroup = results.ageGroup || ctx.ageGroup || null;
  const baselineProfile = kind === 'primary' ? null : ctx.baseline?.profiles?.[pk] || null;
  out.push(categoriesTable(pk, ageGroup, results.scores || {}, baselineProfile ? baselineProfile.scores : null));

  if (baselineProfile && kind === 'final') {
    const eff = rehabEffect(baselineProfile.scores, results.scores || {});
    out.push(para([
      run('По направлению: ', { bold: true }),
      run(`категорий с затруднениями при первичной — ${eff.a}, улучшилось — ${eff.b}` + (eff.percent !== null ? ` (${eff.percent}%)` : ''))
    ], { after: 120 }));
  }
  out.push(goalsBlock(kind, results, baselineProfile));
  if (results.comment) {
    out.push(para(run('Комментарий специалиста', { bold: true }), { after: 40, keepNext: true }));
    out.push(para(run(results.comment), { after: 160 }));
  }
  out.push(para([run('Подпись специалиста: ____________________   '), run(block.specialist?.fullName || '')], { before: 120, after: 240 }));
  return out.join('');
}

function evaluationSection(evaluation, preview) {
  const out = [];
  out.push(para('Оценка эффективности курса', { style: 'Heading1', keepNext: true }));
  if (preview) {
    out.push(para(run('Заключение ещё не выдано: показатели P и U определяются при выдаче заключения, ниже — только автоматически рассчитанные C и R.', { italic: true, color: '595959' }), { after: 120 }));
  }
  const widths = [700, 3000, 900, TEXT_WIDTH - 4600];
  const rows = [row(['', 'Показатель', 'Баллы', 'Основание'].map((h, i) => cell(h, widths[i], { shade: 'D9E2F3', bold: true, align: i === 2 ? 'center' : null })), { header: true })];
  const P = evaluation.P;
  if (!preview) {
    const missing = SERVICE_ACTIVITIES.filter((a) => !P.flags[a.key]).map((a) => a.label.toLowerCase());
    const pText = [
      `Проведено занятий: ${P.sessionsDone} из ${P.sessionsPlanned} запланированных`,
      missing.length ? `не оказано: ${missing.join(', ')}` : 'все мероприятия оказаны'
    ].join('; ');
    rows.push(row([cell('P', widths[0], { bold: true, align: 'center' }), cell('Полнота оказания услуги', widths[1]), cell(String(P.points), widths[2], { align: 'center', bold: true }), cell(pText, widths[3])]));
  }
  const C = evaluation.C;
  rows.push(row([
    cell('C', widths[0], { bold: true, align: 'center' }),
    cell('Достижение целей', widths[1]),
    cell(String(C.points), widths[2], { align: 'center', bold: true }),
    cell(C.total ? `Целей: ${C.total}; достигнуто — ${C.achieved}, частично — ${C.partial}, не достигнуто — ${C.not}` : 'Цели не ставились', widths[3])
  ]));
  const R = evaluation.R;
  rows.push(row([
    cell('R', widths[0], { bold: true, align: 'center' }),
    cell('Реабилитационный эффект', widths[1]),
    cell(String(R.points), widths[2], { align: 'center', bold: true }),
    cell(R.a ? `R = b / a × 100% = ${R.b} / ${R.a} × 100% = ${R.percent}% — ${R.level}` : 'При первичной диагностике затруднений не выявлено — эффект не рассчитывается', widths[3])
  ]));
  if (!preview) {
    const u = SATISFACTION_LEVELS.find((s) => s.value === evaluation.U.points);
    rows.push(row([cell('U', widths[0], { bold: true, align: 'center' }), cell('Удовлетворённость результатами', widths[1]), cell(String(evaluation.U.points), widths[2], { align: 'center', bold: true }), cell(u?.label || '—', widths[3])]));
    rows.push(row([
      cell('K', widths[0], { bold: true, align: 'center', shade: 'F2F2F2' }),
      cell('Итоговая эффективность', widths[1], { bold: true, shade: 'F2F2F2' }),
      cell(String(evaluation.K), widths[2], { align: 'center', bold: true, shade: 'F2F2F2' }),
      cell(`K = P + C + R + U. ${evaluation.effective ? 'Курс результативен' : 'Курс нерезультативен'} (порог — ${EFFECTIVE_THRESHOLD} балла)`, widths[3], { bold: true, shade: 'F2F2F2' })
    ]));
  }
  out.push(table(widths, rows));
  return out.join('');
}

function conclusionSection(session, kind) {
  const c = session.conclusion;
  const out = [para('Заключение', { style: 'Heading1', keepNext: true })];
  if (!c) {
    out.push(para(run('Заключение ещё не выдано', { italic: true }), { after: 200 }));
    return out.join('');
  }
  if (kind === 'primary' && c.verdict) {
    out.push(para([run('Решение: ', { bold: true }), run(VERDICT_LABELS[c.verdict] || c.verdict)], { after: 120 }));
  }
  out.push(para(run(c.summary || ''), { after: 120 }));
  if (c.recommendations) {
    out.push(para(run('Рекомендации', { bold: true }), { after: 40, keepNext: true }));
    out.push(para(run(c.recommendations), { after: 120 }));
  }
  out.push(para([
    run('Заключение выдал(а): ____________________   '),
    run(c.author?.fullName || ''),
    run(c.issuedAt ? `   ${ruDate(c.issuedAt)}` : '')
  ], { before: 200, after: 120 }));
  return out.join('');
}

function documentXml(session, ctx) {
  const kind = session.kind || 'primary';
  const recipient = session.recipient || {};
  const blocks = (session.assignments || [])
    .slice()
    .sort((a, b) => PROFILE_ORDER.indexOf(a.direction?.profileKey) - PROFILE_ORDER.indexOf(b.direction?.profileKey));
  const parts = [];
  parts.push(para('Протокол диагностики по МКФ', { style: 'Title', align: 'center' }));
  parts.push(para(run(KIND_TITLES[kind] || KIND_TITLES.primary, { size: 26 }), { align: 'center', after: 240 }));

  parts.push(infoTable([
    ['Реабилитант', personName(recipient) || '—'],
    ['Дата рождения', ruDate(recipient.birthDate) || 'не указана'],
    ['Возраст на дату диагностики', ctx.age !== null && ctx.age !== undefined ? `${ctx.age}` : 'не определён'],
    ['Возрастная группа МКФ', ctx.ageGroup ? ageGroupLabel(ctx.ageGroup) : 'не определена — показаны все категории'],
    ['Диагноз', recipient.diagnosis || ''],
    ['Дата диагностики', ruDate(session.date)],
    ['Первичная диагностика', kind === 'primary' ? null : (ctx.baseline ? `от ${ruDate(ctx.baseline.date)}` : 'по МКФ не проводилась')]
  ]));

  parts.push(para('Шкала оценки', { style: 'Heading1', keepNext: true }));
  parts.push(para(run('Чем выше балл, тем сильнее выражены затруднения. Улучшение — снижение балла относительно первичной диагностики.', { color: '404040' }), { after: 120 }));
  parts.push(scaleLegend());

  parts.push(para('Результаты по направлениям', { style: 'Heading1', keepNext: true }));
  if (!blocks.length) parts.push(para(run('Специалисты ещё не подключены к диагностике', { italic: true })));
  for (const b of blocks) parts.push(blockSection(b, kind, ctx));

  if (kind === 'final') {
    const done = new Set(blocks.filter((b) => b.blockStatus === 'completed' && isMkfResults(b.results)).map((b) => b.direction?.profileKey));
    const missing = Object.keys(ctx.baseline?.profiles || {}).filter((pk) => !done.has(pk));
    if (missing.length) {
      parts.push(para([run('Не проведена повторная диагностика по направлениям: ', { bold: true }), run(missing.map(profileLabel).join(', '))], { after: 160 }));
    }
    const stored = session.conclusion?.evaluation || null;
    if (stored) {
      parts.push(evaluationSection(stored, false));
    } else if (ctx.baseline) {
      const { evaluation } = buildEvaluation({
        primaryResults: Object.values(ctx.baseline.profiles).flatMap((p) => p.results || []),
        repeatResults: blocks.filter((b) => b.blockStatus === 'completed' && isMkfResults(b.results)).map((b) => b.results),
        input: {},
        sessionsDoneAuto: 0
      });
      parts.push(evaluationSection(evaluation, true));
    }
  }

  parts.push(conclusionSection(session, kind));
  parts.push(para(run(`Сформировано ${ruDate(new Date())}`, { size: 16, color: '808080' }), { align: 'right', before: 240 }));

  const sect = `<w:sectPr><w:pgSz w:w="${PAGE_WIDTH}" w:h="${PAGE_HEIGHT}"/>` +
    `<w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<w:body>${parts.join('')}${sect}</w:body></w:document>`;
}

const STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>' +
  '<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="ru-RU" w:eastAsia="ru-RU" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>' +
  '<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
  '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
  '<w:pPr><w:spacing w:after="60"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr></w:style>' +
  '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
  '<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>' +
  '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
  '<w:pPr><w:keepNext/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="2F5496"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>' +
  '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>' +
  '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
  '</w:styles>';

const CONTENT_TYPES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
  '</Types>';

const ROOT_RELS_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  '</Relationships>';

const DOC_RELS_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '</Relationships>';

function coreXml(title) {
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${esc(title)}</dc:title><dc:creator>ERP-Реабилитация</dc:creator>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>` +
    '</cp:coreProperties>';
}

export async function buildMkfProtocol({ session, ctx }) {
  const zip = new PizZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES_XML);
  zip.file('_rels/.rels', ROOT_RELS_XML);
  zip.file('docProps/core.xml', coreXml(`Протокол МКФ — ${personName(session.recipient)}`));
  zip.file('word/_rels/document.xml.rels', DOC_RELS_XML);
  zip.file('word/styles.xml', STYLES_XML);
  zip.file('word/document.xml', documentXml(session, ctx || {}));
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export function protocolFileName(session) {
  const last = String(session.recipient?.lastName || 'реабилитант').trim().replace(/[\\/:*?"<>|\s]+/g, '_') || 'реабилитант';
  const kind = { primary: 'первичная', interim: 'промежуточная', final: 'повторная' }[session.kind || 'primary'] || 'диагностика';
  const date = ruDate(session.date).replace(/\./g, '-');
  return `Протокол_МКФ_${kind}_${last}${date ? '_' + date : ''}.docx`;
}
