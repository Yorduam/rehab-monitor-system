<template>
  <div class="mkf" :class="{ 'mkf--readonly': readonly }">
    <div class="mkf-top">
      <div class="mkf-progress" :class="{ 'is-full': progress.total && progress.filled === progress.total }">
        <div class="mkf-progress-text">
          Оценено <b>{{ progress.filled }}</b> из {{ progress.total }}
          <span v-if="ageGroupText" class="mkf-age">· {{ ageGroupText }}</span>
        </div>
        <div class="mkf-progress-track" aria-hidden="true">
          <div class="mkf-progress-fill" :style="{ width: progressPct + '%' }"></div>
        </div>
      </div>
      <button type="button" class="mkf-legend-toggle" :aria-expanded="legendOpen" @click="legendOpen = !legendOpen">
        Шкала 0–4
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true" :class="{ 'is-open': legendOpen }"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
    </div>

    <div v-if="legendOpen" class="mkf-legend">
      <p class="mkf-legend-note">Чем выше балл, тем сильнее выражены затруднения.<template v-if="baseline"> Улучшение — снижение балла относительно первичной диагностики.</template></p>
      <ul>
        <li v-for="s in MKF_SCALE" :key="s.value">
          <span class="mkf-dot" :class="'sev-' + s.value">{{ s.value }}</span>
          <span class="mkf-legend-label">{{ s.label }}</span>
          <span class="mkf-legend-range">{{ s.range }}</span>
        </li>
      </ul>
    </div>

    <p v-if="!ageGroup" class="mkf-warn">Дата рождения не указана — показаны все категории направления. Укажите дату рождения в карточке, чтобы бланк соответствовал возрасту.</p>

    <div class="mkf-table" role="list">
      <template v-for="row in rows" :key="row.type + row.code">
        <div v-if="row.type === 'group'" class="mkf-group" role="presentation">
          <span class="mkf-code">{{ formatCode(row.code) }}</span>
          <span class="mkf-group-title">{{ row.title }}</span>
        </div>
        <div v-else class="mkf-row" :class="{ 'is-empty': !isScored(scores[row.code]) && !readonly, 'in-group': !!row.group }" role="listitem">
          <div class="mkf-cat">
            <span class="mkf-code">{{ formatCode(row.code) }}</span>
            <div class="mkf-cat-text">
              <span class="mkf-cat-title">{{ row.title }}</span>
              <span
                v-if="row.hint"
                class="mkf-cat-hint"
                role="button"
                tabindex="0"
                :class="{ 'is-open': openHints.has(row.code) }"
                :aria-expanded="openHints.has(row.code)"
                :title="openHints.has(row.code) ? 'Свернуть пояснение' : 'Показать пояснение полностью'"
                @click="toggleHint(row.code)"
                @keydown.enter.prevent="toggleHint(row.code)"
                @keydown.space.prevent="toggleHint(row.code)"
              >{{ row.hint }}</span>
            </div>
          </div>
          <div class="mkf-score">
            <div v-if="baseline" class="mkf-was" :title="baselineTitle(row.code)">
              <span class="mkf-was-label">Было</span>
              <span class="mkf-dot mkf-dot--sm" :class="isScored(baselineScores[row.code]) ? 'sev-' + baselineScores[row.code] : 'sev-none'">{{ isScored(baselineScores[row.code]) ? baselineScores[row.code] : '—' }}</span>
            </div>
            <div class="mkf-seg" role="radiogroup" :aria-label="formatCode(row.code) + ' ' + row.title">
              <button
                v-for="s in MKF_SCALE"
                :key="s.value"
                type="button"
                role="radio"
                class="mkf-seg-btn"
                :class="[{ 'is-on': scores[row.code] === s.value }, 'sev-' + s.value]"
                :aria-checked="scores[row.code] === s.value"
                :disabled="readonly"
                :title="s.label + ' (' + s.range + ')'"
                @click="setScore(row.code, s.value)"
              >{{ s.value }}</button>
            </div>
            <div class="mkf-dyn" v-if="baseline" :class="'dyn-' + (dynamics(row.code) || 'none')">
              {{ DYN_LABELS[dynamics(row.code)] || '' }}
            </div>
          </div>
          <div class="mkf-score-label" :class="isScored(scores[row.code]) ? 'sev-text-' + scores[row.code] : ''">
            {{ isScored(scores[row.code]) ? scaleLabel(scores[row.code]) + ' · ' + scaleRange(scores[row.code]) : (readonly ? 'не оценено' : 'выберите балл') }}
          </div>
        </div>
      </template>
    </div>

    <section v-if="kind === 'primary'" class="mkf-section">
      <h4 class="mkf-section-title">Цели на курс</h4>
      <p class="mkf-section-sub">По каким затруднениям работаем и какого результата ждём. На повторной диагностике по каждой цели отмечается, достигнута ли она.</p>
      <ol v-if="goals.length" class="mkf-goals">
        <li v-for="(g, i) in goals" :key="g.id" class="mkf-goal">
          <span class="mkf-goal-num">{{ i + 1 }}</span>
          <template v-if="readonly">
            <span class="mkf-goal-text">{{ g.text }}</span>
          </template>
          <template v-else>
            <textarea
              class="mkf-input mkf-goal-input"
              rows="2"
              :maxlength="MAX_GOAL_LENGTH"
              :value="g.text"
              :aria-label="'Цель ' + (i + 1)"
              placeholder="Например: снизить тревожность в новых ситуациях"
              @input="setGoalText(g.id, $event.target.value)"
            ></textarea>
            <button type="button" class="mkf-icon-btn" :aria-label="'Удалить цель ' + (i + 1)" @click="removeGoal(g.id)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </template>
        </li>
      </ol>
      <p v-else-if="readonly" class="mkf-muted">Цели не поставлены.</p>
      <button v-if="!readonly" type="button" class="mkf-add" :disabled="goals.length >= MAX_GOALS" @click="addGoal">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        Добавить цель
      </button>

      <div class="mkf-planned">
        <label :for="uid + '-planned'" class="mkf-planned-label">Сколько занятий планируется на курс</label>
        <input
          v-if="!readonly"
          :id="uid + '-planned'"
          class="mkf-input mkf-planned-input"
          type="number"
          inputmode="numeric"
          min="0"
          :max="MAX_PLANNED_SESSIONS"
          :value="modelValue?.plannedSessions ?? ''"
          @input="setPlanned($event.target.value)"
        />
        <span v-else :id="uid + '-planned'" class="mkf-planned-value">{{ Number.isInteger(modelValue?.plannedSessions) ? modelValue.plannedSessions : '—' }}</span>
      </div>
    </section>

    <section v-else-if="kind === 'final'" class="mkf-section">
      <h4 class="mkf-section-title">Достижение целей курса</h4>
      <p class="mkf-section-sub">Цели поставлены на первичной диагностике<template v-if="baselinePlanned !== null">; было запланировано занятий: {{ baselinePlanned }}</template>.</p>
      <p v-if="!goals.length" class="mkf-muted">На первичной диагностике цели по этому направлению не ставились.</p>
      <ol v-else class="mkf-goals">
        <li v-for="(g, i) in goals" :key="g.id" class="mkf-goal mkf-goal--status">
          <span class="mkf-goal-num">{{ i + 1 }}</span>
          <span class="mkf-goal-text">{{ g.text }}</span>
          <div class="mkf-goal-status" role="radiogroup" :aria-label="'Результат по цели ' + (i + 1)">
            <button
              v-for="st in GOAL_STATUSES"
              :key="st.value"
              type="button"
              role="radio"
              class="mkf-status-btn"
              :class="[{ 'is-on': g.status === st.value }, 'st-' + st.value]"
              :aria-checked="g.status === st.value"
              :disabled="readonly"
              @click="setGoalStatus(g.id, st.value)"
            >{{ st.label }}</button>
          </div>
        </li>
      </ol>
    </section>

    <section v-else-if="baseline && baselineGoals.length" class="mkf-section">
      <h4 class="mkf-section-title">Цели курса</h4>
      <p class="mkf-section-sub">Поставлены на первичной диагностике — для ориентира, на промежуточной не оцениваются.</p>
      <ol class="mkf-goals">
        <li v-for="(g, i) in baselineGoals" :key="g.id" class="mkf-goal">
          <span class="mkf-goal-num">{{ i + 1 }}</span>
          <span class="mkf-goal-text">{{ g.text }}</span>
        </li>
      </ol>
    </section>

    <section class="mkf-section">
      <h4 class="mkf-section-title"><label :for="uid + '-comment'">Комментарий специалиста</label></h4>
      <textarea
        v-if="!readonly"
        :id="uid + '-comment'"
        class="mkf-input mkf-comment"
        rows="3"
        :maxlength="MAX_COMMENT_LENGTH"
        :value="modelValue?.comment || ''"
        placeholder="Особенности, наблюдения, рекомендации по направлению"
        @input="patch({ comment: $event.target.value })"
      ></textarea>
      <p v-else :id="uid + '-comment'" class="mkf-comment-text">{{ modelValue?.comment || 'Комментария нет.' }}</p>
    </section>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import {
  MKF_SCALE, GOAL_STATUSES, MAX_GOALS, MAX_GOAL_LENGTH, MAX_COMMENT_LENGTH, MAX_PLANNED_SESSIONS,
  sheetRows, formatCode, scaleLabel, ageGroupLabel, blockProgress, dynamicsOf, emptyMkfResults
} from '../utils/mkf'

const props = defineProps({
  profileKey: { type: String, required: true },
  ageGroup: { type: String, default: null },
  kind: { type: String, default: 'primary' },
  modelValue: { type: Object, default: null },
  baseline: { type: Object, default: null },
  readonly: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])

let seq = 0
const uid = 'mkf-' + Math.random().toString(36).slice(2, 8)
const legendOpen = ref(false)
const openHints = ref(new Set())

function toggleHint(code) {
  const next = new Set(openHints.value)
  if (next.has(code)) next.delete(code)
  else next.add(code)
  openHints.value = next
}

const DYN_LABELS = { better: 'Лучше', worse: 'Хуже', same: 'Без изм.' }

const isScored = (v) => Number.isInteger(v) && v >= 0 && v <= 4
const scaleRange = (v) => MKF_SCALE.find((s) => s.value === v)?.range || ''

const current = computed(() => props.modelValue || emptyMkfResults(props.ageGroup))
const scores = computed(() => current.value.scores || {})
const baselineScores = computed(() => props.baseline?.scores || {})
const baselineGoals = computed(() => props.baseline?.goals || [])
const goals = computed(() => {
  const own = current.value.goals || []
  if (props.kind !== 'final' || !baselineGoals.value.length) return own
  const status = new Map(own.map((g) => [g.id, g.status || null]))
  return baselineGoals.value.map((g) => ({ id: g.id, text: g.text, status: status.get(g.id) || null }))
})
const rows = computed(() => sheetRows(props.profileKey, props.ageGroup))
const progress = computed(() => blockProgress(props.profileKey, { ...current.value, format: 'mkf-1' }, props.ageGroup))
const progressPct = computed(() => progress.value.total ? Math.round(progress.value.filled / progress.value.total * 100) : 0)
const ageGroupText = computed(() => props.ageGroup ? 'возрастная группа ' + ageGroupLabel(props.ageGroup) : '')
const baselinePlanned = computed(() => Number.isInteger(props.baseline?.plannedSessions) ? props.baseline.plannedSessions : null)

const dynamics = (code) => dynamicsOf(baselineScores.value[code], scores.value[code])
const baselineTitle = (code) => {
  const v = baselineScores.value[code]
  return isScored(v) ? 'Первичная: ' + scaleLabel(v) : 'На первичной не оценивалось'
}

function patch(part) {
  if (props.readonly) return
  emit('update:modelValue', { ...current.value, ...part })
}

function setScore(code, value) {
  const next = { ...scores.value }
  if (next[code] === value) delete next[code]
  else next[code] = value
  patch({ scores: next })
}

function newGoalId() {
  seq += 1
  return 'g' + Date.now().toString(36) + seq.toString(36) + Math.random().toString(36).slice(2, 6)
}

function addGoal() {
  if (goals.value.length >= MAX_GOALS) return
  patch({ goals: [...goals.value, { id: newGoalId(), text: '' }] })
}

function removeGoal(id) {
  patch({ goals: goals.value.filter((g) => g.id !== id) })
}

function setGoalText(id, text) {
  patch({ goals: goals.value.map((g) => (g.id === id ? { ...g, text } : g)) })
}

function setGoalStatus(id, status) {
  patch({ goals: goals.value.map((g) => (g.id === id ? { ...g, status: g.status === status ? null : status } : g)) })
}

function setPlanned(raw) {
  const value = String(raw ?? '').trim()
  if (value === '') return patch({ plannedSessions: null })
  const n = Number(value)
  patch({ plannedSessions: Number.isInteger(n) ? Math.max(0, Math.min(MAX_PLANNED_SESSIONS, n)) : null })
}
</script>

<style scoped>
.mkf {
  --mkf-ink: #1A211A;
  --mkf-muted: #4F564A;
  --mkf-subtle: #6E7368;
  --mkf-line: #E4DECF;
  --mkf-line-soft: #EFEADC;
  --mkf-paper: #FFFFFF;
  --mkf-soft: #F7F4ED;
  --sev-0: #4E7A3A;
  --sev-0-bg: #E6F0DA;
  --sev-1: #6F7F2C;
  --sev-1-bg: #EEF0D2;
  --sev-2: #A0661D;
  --sev-2-bg: #F8E8CC;
  --sev-3: #B0533F;
  --sev-3-bg: #F6DDD3;
  --sev-4: #7A2A20;
  --sev-4-bg: #EFD0C8;
  color: var(--mkf-ink);
  font-size: 0.9375rem;
}

.mkf-top {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin-bottom: 0.75rem;
}
.mkf-progress { flex: 1; min-width: 0; }
.mkf-progress-text { font-size: 0.8125rem; color: var(--mkf-muted); margin-bottom: 0.35rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mkf-progress-text b { color: var(--mkf-ink); }
.mkf-age { color: var(--mkf-subtle); }
.mkf-progress-track { height: 0.375rem; background: var(--mkf-line-soft); border-radius: 999px; overflow: hidden; }
.mkf-progress-fill { height: 100%; background: #8AAB6A; border-radius: inherit; transition: width 0.25s ease; }
.mkf-progress.is-full .mkf-progress-fill { background: #4E7A3A; }

.mkf-legend-toggle {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--mkf-line);
  border-radius: 999px;
  background: var(--mkf-paper);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--mkf-muted);
  cursor: pointer;
}
.mkf-legend-toggle svg { width: 0.875rem; height: 0.875rem; transition: transform 0.2s ease; }
.mkf-legend-toggle svg.is-open { transform: rotate(180deg); }

.mkf-legend {
  background: var(--mkf-soft);
  border: 1px solid var(--mkf-line-soft);
  border-radius: 0.75rem;
  padding: 0.75rem 0.9rem;
  margin-bottom: 0.9rem;
}
.mkf-legend-note { font-size: 0.8125rem; color: var(--mkf-muted); margin: 0 0 0.5rem; }
.mkf-legend ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.35rem; }
.mkf-legend li { display: grid; grid-template-columns: 1.75rem 1fr auto; align-items: center; gap: 0.6rem; font-size: 0.875rem; }
.mkf-legend-range { color: var(--mkf-subtle); font-variant-numeric: tabular-nums; }

.mkf-warn {
  margin: 0 0 0.75rem;
  padding: 0.6rem 0.8rem;
  border-radius: 0.6rem;
  background: #FBF1DD;
  color: #6F4514;
  font-size: 0.8125rem;
}

.mkf-dot {
  display: inline-grid;
  place-items: center;
  width: 1.625rem;
  height: 1.625rem;
  border-radius: 50%;
  font-weight: 700;
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}
.mkf-dot--sm { width: 1.5rem; height: 1.5rem; font-size: 0.75rem; }
.mkf-dot.sev-0 { background: var(--sev-0-bg); color: var(--sev-0); }
.mkf-dot.sev-1 { background: var(--sev-1-bg); color: var(--sev-1); }
.mkf-dot.sev-2 { background: var(--sev-2-bg); color: var(--sev-2); }
.mkf-dot.sev-3 { background: var(--sev-3-bg); color: var(--sev-3); }
.mkf-dot.sev-4 { background: var(--sev-4-bg); color: var(--sev-4); }
.mkf-dot.sev-none { background: var(--mkf-line-soft); color: var(--mkf-subtle); }

.mkf-table {
  border: 1px solid var(--mkf-line);
  border-radius: 0.875rem;
  overflow: hidden;
  background: var(--mkf-paper);
}
.mkf-group {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
  padding: 0.55rem 0.9rem;
  background: var(--mkf-soft);
  border-top: 1px solid var(--mkf-line);
  font-weight: 600;
  font-size: 0.875rem;
}
.mkf-table > :first-child { border-top: none; }
.mkf-group-title { color: var(--mkf-ink); }

.mkf-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: "cat score" "cat label";
  column-gap: 1rem;
  row-gap: 0.2rem;
  align-items: center;
  padding: 0.65rem 0.9rem;
  border-top: 1px solid var(--mkf-line-soft);
}
.mkf-row.is-empty { background: linear-gradient(90deg, rgba(176, 114, 35, 0.06), rgba(176, 114, 35, 0) 40%); }
.mkf-row.in-group .mkf-cat { padding-left: 0.75rem; }
.mkf-cat { grid-area: cat; display: flex; gap: 0.75rem; align-items: baseline; min-width: 0; }
.mkf-code {
  flex: none;
  min-width: 3.75rem;
  font-family: ui-monospace, "SFMono-Regular", Consolas, monospace;
  font-size: 0.8125rem;
  color: var(--mkf-subtle);
  white-space: nowrap;
}
.mkf-cat-text { display: flex; flex-direction: column; min-width: 0; }
.mkf-cat-title { font-weight: 500; line-height: 1.35; }
.mkf-cat-hint {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  max-height: 2.7em;
  margin-top: 0.15rem;
  font-size: 0.78rem;
  line-height: 1.35;
  color: var(--mkf-subtle);
  cursor: pointer;
}
.mkf-cat-hint.is-open { display: block; -webkit-line-clamp: unset; line-clamp: unset; max-height: none; }
.mkf-cat-hint:focus-visible { outline: 2px solid #2F4A2F; outline-offset: 2px; border-radius: 3px; }

.mkf-score { grid-area: score; display: flex; align-items: center; gap: 0.6rem; justify-self: end; }
.mkf-score-label {
  grid-area: label;
  justify-self: end;
  font-size: 0.75rem;
  color: var(--mkf-subtle);
  min-height: 1.1rem;
  line-height: 1.1rem;
  white-space: nowrap;
}
.mkf-score-label.sev-text-0 { color: var(--sev-0); }
.mkf-score-label.sev-text-1 { color: var(--sev-1); }
.mkf-score-label.sev-text-2 { color: var(--sev-2); }
.mkf-score-label.sev-text-3 { color: var(--sev-3); }
.mkf-score-label.sev-text-4 { color: var(--sev-4); }

.mkf-was { display: flex; flex-direction: column; align-items: center; gap: 0.1rem; width: 2.5rem; }
.mkf-was-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--mkf-subtle); }

.mkf-seg {
  display: inline-grid;
  grid-template-columns: repeat(5, 2.5rem);
  border: 1px solid var(--mkf-line);
  border-radius: 0.6rem;
  overflow: hidden;
  background: var(--mkf-paper);
}
.mkf-seg-btn {
  height: 2.25rem;
  border: none;
  border-left: 1px solid var(--mkf-line-soft);
  background: transparent;
  font: inherit;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--mkf-muted);
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;
}
.mkf-seg-btn:first-child { border-left: none; }
.mkf-seg-btn:hover:not(:disabled) { background: var(--mkf-soft); }
.mkf-seg-btn:focus-visible { outline: 2px solid #2F4A2F; outline-offset: -2px; }
.mkf-seg-btn.is-on.sev-0 { background: var(--sev-0); color: #fff; }
.mkf-seg-btn.is-on.sev-1 { background: var(--sev-1); color: #fff; }
.mkf-seg-btn.is-on.sev-2 { background: var(--sev-2); color: #fff; }
.mkf-seg-btn.is-on.sev-3 { background: var(--sev-3); color: #fff; }
.mkf-seg-btn.is-on.sev-4 { background: var(--sev-4); color: #fff; }
.mkf-seg-btn:disabled { cursor: default; }
.mkf--readonly .mkf-seg-btn:not(.is-on) { color: #B9B4A8; }

.mkf-dyn {
  width: 4.25rem;
  font-size: 0.75rem;
  font-weight: 600;
  text-align: left;
  white-space: nowrap;
}
.mkf-dyn.dyn-better { color: var(--sev-0); }
.mkf-dyn.dyn-worse { color: var(--sev-3); }
.mkf-dyn.dyn-same { color: var(--mkf-subtle); }

.mkf-section { margin-top: 1.25rem; }
.mkf-section-title { font-size: 0.9375rem; font-weight: 650; margin: 0 0 0.25rem; }
.mkf-section-sub { font-size: 0.8125rem; color: var(--mkf-subtle); margin: 0 0 0.65rem; }
.mkf-muted { font-size: 0.875rem; color: var(--mkf-subtle); margin: 0.25rem 0 0.5rem; }

.mkf-goals { list-style: none; margin: 0 0 0.5rem; padding: 0; display: grid; gap: 0.5rem; }
.mkf-goal { display: grid; grid-template-columns: 1.75rem minmax(0, 1fr) auto; gap: 0.6rem; align-items: start; }
.mkf-goal--status { grid-template-columns: 1.75rem minmax(0, 1fr); }
.mkf-goal--status .mkf-goal-status { grid-column: 2; }
.mkf-goal-num {
  width: 1.75rem; height: 1.75rem; border-radius: 50%;
  display: grid; place-items: center;
  background: var(--mkf-soft); color: var(--mkf-muted);
  font-size: 0.8125rem; font-weight: 700;
}
.mkf-goal-text { padding-top: 0.2rem; line-height: 1.45; overflow-wrap: anywhere; }

.mkf-input {
  width: 100%;
  border: 1px solid var(--mkf-line);
  border-radius: 0.6rem;
  background: var(--mkf-paper);
  padding: 0.55rem 0.7rem;
  font: inherit;
  color: inherit;
  line-height: 1.45;
}
.mkf-input:focus { outline: none; border-color: #5F7E45; box-shadow: 0 0 0 3px rgba(95, 126, 69, 0.22); }
.mkf-goal-input { resize: vertical; min-height: 2.6rem; }
.mkf-comment { resize: vertical; min-height: 4.5rem; }
.mkf-comment-text { white-space: pre-wrap; color: var(--mkf-muted); margin: 0; }

.mkf-icon-btn {
  width: 2.25rem; height: 2.25rem;
  display: grid; place-items: center;
  border: 1px solid var(--mkf-line);
  border-radius: 0.6rem;
  background: var(--mkf-paper);
  color: var(--mkf-subtle);
  cursor: pointer;
}
.mkf-icon-btn:hover { color: #B0533F; border-color: #F3D8CE; background: #FAE9E0; }
.mkf-icon-btn svg { width: 1rem; height: 1rem; }

.mkf-add {
  display: inline-flex; align-items: center; gap: 0.4rem;
  padding: 0.5rem 0.85rem;
  border: 1px dashed #B9C9A3;
  border-radius: 0.6rem;
  background: #EEF4E2;
  color: #2F4A2F;
  font: inherit; font-size: 0.875rem; font-weight: 600;
  cursor: pointer;
}
.mkf-add:disabled { opacity: 0.5; cursor: not-allowed; }
.mkf-add svg { width: 0.95rem; height: 0.95rem; }

.mkf-planned {
  display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;
  margin-top: 0.9rem;
  padding: 0.7rem 0.85rem;
  background: var(--mkf-soft);
  border-radius: 0.75rem;
}
.mkf-planned-label { font-weight: 600; font-size: 0.875rem; flex: 1; min-width: 12rem; }
.mkf-planned-input { width: 6.5rem; text-align: center; }
.mkf-planned-value { font-weight: 700; font-size: 1.05rem; }

.mkf-goal-status { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.35rem; margin-top: 0.4rem; }
.mkf-status-btn {
  min-height: 2.25rem;
  padding: 0.35rem 0.5rem;
  border: 1px solid var(--mkf-line);
  border-radius: 0.55rem;
  background: var(--mkf-paper);
  font: inherit; font-size: 0.8125rem; font-weight: 600;
  color: var(--mkf-muted);
  cursor: pointer;
  line-height: 1.2;
}
.mkf-status-btn:disabled { cursor: default; }
.mkf-status-btn.is-on.st-achieved { background: var(--sev-0); border-color: var(--sev-0); color: #fff; }
.mkf-status-btn.is-on.st-partial { background: var(--sev-2); border-color: var(--sev-2); color: #fff; }
.mkf-status-btn.is-on.st-not { background: var(--sev-3); border-color: var(--sev-3); color: #fff; }
.mkf--readonly .mkf-status-btn:not(.is-on) { color: #B9B4A8; }

@media (max-width: 40rem) {
  .mkf-row {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "cat" "score" "label";
    row-gap: 0.45rem;
    padding: 0.7rem 0.75rem;
  }
  .mkf-row.in-group .mkf-cat { padding-left: 0; }
  .mkf-score { justify-self: stretch; }
  .mkf-seg { flex: 1; grid-template-columns: repeat(5, minmax(0, 1fr)); }
  .mkf-seg-btn { height: 2.5rem; }
  .mkf-score-label { justify-self: start; }
  .mkf-dyn { width: 3.5rem; }
  .mkf-code { min-width: 3.25rem; }
  .mkf-goal-status { grid-template-columns: minmax(0, 1fr); }
}
</style>
