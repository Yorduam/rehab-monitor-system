<template>
  <div class="mev">
    <div class="mev-grid">
      <article class="mev-card">
        <header class="mev-head">
          <span class="mev-letter">P</span>
          <span class="mev-name">Полнота оказания услуги</span>
          <span class="mev-points">{{ P.points }}</span>
        </header>
        <ul class="mev-checks">
          <li v-for="a in SERVICE_ACTIVITIES" :key="a.key">
            <label class="mev-check" :class="{ 'is-auto': AUTO_ACTIVITIES.includes(a.key) || readonly }">
              <input
                type="checkbox"
                :checked="P.flags[a.key]"
                :disabled="readonly || AUTO_ACTIVITIES.includes(a.key)"
                @change="setFlag(a.key, $event.target.checked)"
              />
              <span>{{ a.label }}</span>
              <small v-if="AUTO_ACTIVITIES.includes(a.key)">автоматически</small>
            </label>
          </li>
        </ul>
        <div class="mev-sessions">
          <template v-if="readonly">
            Проведено занятий: <b>{{ P.sessionsDone }}</b> из {{ P.sessionsPlanned }} запланированных
          </template>
          <template v-else>
            <label :for="uid + '-done'">Проведено занятий</label>
            <input
              :id="uid + '-done'"
              class="mev-input"
              type="number"
              inputmode="numeric"
              min="0"
              :value="sessionsDoneValue"
              @input="setDone($event.target.value)"
            />
            <span class="mev-of">из {{ P.sessionsPlanned }}</span>
            <small class="mev-hint">По расписанию отмечено проведёнными: {{ preview?.sessionsDoneAuto ?? 0 }}</small>
          </template>
        </div>
        <p v-if="P.belowPlan" class="mev-warn">Проведено меньше запланированного — по правилу оценки P = 0.</p>
      </article>

      <article class="mev-card">
        <header class="mev-head">
          <span class="mev-letter">C</span>
          <span class="mev-name">Достижение целей</span>
          <span class="mev-points">{{ C.points }}</span>
        </header>
        <p v-if="!C.total" class="mev-muted">Цели на курс не ставились.</p>
        <template v-else>
          <div class="mev-goal-sum">
            <span class="g-ok">Достигнуто: {{ C.achieved }}</span>
            <span class="g-part">Частично: {{ C.partial }}</span>
            <span class="g-not">Не достигнуто: {{ C.not }}</span>
          </div>
          <ol class="mev-goals">
            <li v-for="g in C.goals || []" :key="g.id">
              <span class="mev-goal-text">{{ g.text }}</span>
              <span class="mev-goal-st" :class="'st-' + (g.status || 'none')">{{ statusLabel(g.status) }}</span>
            </li>
          </ol>
        </template>
        <p class="mev-rule">Все достигнуты — 2; часть достигнута или достигнута частично — 1; ни одна — 0.</p>
      </article>

      <article class="mev-card">
        <header class="mev-head">
          <span class="mev-letter">R</span>
          <span class="mev-name">Реабилитационный эффект</span>
          <span class="mev-points">{{ R.points }}</span>
        </header>
        <template v-if="R.a">
          <div class="mev-formula">R = b / a × 100% = {{ R.b }} / {{ R.a }} × 100% = <b>{{ R.percent }}%</b></div>
          <div class="mev-level">{{ R.level }}</div>
          <p class="mev-muted">a — категорий с затруднениями (1–4) на первичной, b — из них улучшилось на повторной.</p>
        </template>
        <p v-else class="mev-muted">На первичной диагностике затруднений не выявлено — эффект не рассчитывается.</p>
        <p class="mev-rule">0–9% — отсутствует (0); 10–54% — незначительный (1); 55–74% — удовлетворительный (2); 75% и выше — высокий (2).</p>
      </article>

      <article class="mev-card">
        <header class="mev-head">
          <span class="mev-letter">U</span>
          <span class="mev-name">Удовлетворённость результатами</span>
          <span class="mev-points">{{ U.points ?? '—' }}</span>
        </header>
        <div class="mev-options" role="radiogroup" aria-label="Удовлетворённость результатами">
          <button
            v-for="s in SATISFACTION_LEVELS"
            :key="s.value"
            type="button"
            role="radio"
            class="mev-option"
            :class="{ 'is-on': U.points === s.value && U.chosen }"
            :aria-checked="U.points === s.value && U.chosen"
            :disabled="readonly"
            @click="setSatisfaction(s.value)"
          >
            <span class="mev-option-title">{{ s.label }} · {{ s.value }}</span>
            <span class="mev-option-hint">{{ s.hint }}</span>
          </button>
        </div>
      </article>
    </div>

    <div class="mev-total" :class="effective === null ? 'is-pending' : effective ? 'is-ok' : 'is-bad'">
      <div class="mev-total-k">
        <span class="mev-total-label">K = P + C + R + U</span>
        <span class="mev-total-value">{{ effective === null ? '—' : K }}</span>
      </div>
      <div class="mev-total-text">
        <template v-if="effective === null">Отметьте удовлетворённость, чтобы получить итог.</template>
        <template v-else-if="effective">Курс результативен</template>
        <template v-else>Курс нерезультативен</template>
        <small>Порог результативности — {{ EFFECTIVE_THRESHOLD }} балла из 8</small>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import {
  SERVICE_ACTIVITIES, SATISFACTION_LEVELS, GOAL_STATUSES, EFFECTIVE_THRESHOLD, completenessScore
} from '../utils/mkf'

const props = defineProps({
  preview: { type: Object, default: null },
  evaluation: { type: Object, default: null },
  modelValue: { type: Object, default: () => ({}) },
  readonly: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])

const uid = 'mev-' + Math.random().toString(36).slice(2, 8)
const AUTO_ACTIVITIES = ['primary', 'repeat']

const input = computed(() => props.modelValue || {})
const stored = computed(() => (props.readonly ? props.evaluation : null))

const sessionsDoneValue = computed(() => {
  const v = input.value.sessionsDone
  return v === null || v === undefined || v === '' ? (props.preview?.sessionsDoneAuto ?? '') : v
})

const P = computed(() => {
  if (stored.value) return stored.value.P
  const done = Number(sessionsDoneValue.value)
  return completenessScore({
    primary: true,
    repeat: true,
    informing: input.value.informing === true,
    consulting: input.value.consulting === true,
    practice: input.value.practice !== false,
    sessionsPlanned: props.preview?.sessionsPlanned ?? 0,
    sessionsDone: Number.isInteger(done) ? done : 0
  })
})
const C = computed(() => (stored.value ? stored.value.C : props.preview?.C) || { total: 0, achieved: 0, partial: 0, not: 0, points: 0, goals: [] })
const R = computed(() => (stored.value ? stored.value.R : props.preview?.R) || { a: 0, b: 0, percent: null, level: null, points: 0 })
const U = computed(() => {
  if (stored.value) return { points: stored.value.U?.points ?? 0, chosen: true }
  const v = input.value.satisfaction
  return [0, 1, 2].includes(v) ? { points: v, chosen: true } : { points: null, chosen: false }
})
const K = computed(() => (stored.value ? stored.value.K : P.value.points + C.value.points + R.value.points + (U.value.points ?? 0)))
const effective = computed(() => {
  if (stored.value) return stored.value.effective
  if (!U.value.chosen) return null
  return K.value >= EFFECTIVE_THRESHOLD
})

const statusLabel = (s) => GOAL_STATUSES.find((x) => x.value === s)?.label || 'Не отмечено'

function patch(part) {
  if (props.readonly) return
  emit('update:modelValue', { ...input.value, ...part })
}

function setFlag(key, value) {
  if (AUTO_ACTIVITIES.includes(key)) return
  patch({ [key]: value })
}

function setDone(raw) {
  const v = String(raw ?? '').trim()
  if (v === '') return patch({ sessionsDone: null })
  const n = Number(v)
  patch({ sessionsDone: Number.isInteger(n) && n >= 0 ? n : null })
}

function setSatisfaction(value) {
  patch({ satisfaction: value })
}
</script>

<style scoped>
.mev { --ink: #1A211A; --muted: #4F564A; --subtle: #6E7368; --line: #E4DECF; --soft: #F7F4ED; }
.mev-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.875rem; }
.mev-card {
  border: 1px solid var(--line);
  border-radius: 0.875rem;
  background: #fff;
  padding: 0.9rem 1rem 1rem;
  min-width: 0;
}
.mev-head { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.7rem; }
.mev-letter {
  width: 2rem; height: 2rem; border-radius: 0.55rem;
  display: grid; place-items: center;
  background: #1E2F1E; color: #F4F8EC;
  font-weight: 700; font-family: "Lora", Georgia, serif;
}
.mev-name { flex: 1; font-weight: 650; line-height: 1.25; }
.mev-points {
  min-width: 2rem; height: 2rem; padding: 0 0.5rem;
  display: grid; place-items: center;
  border-radius: 999px; background: #EEF4E2; color: #2F4A2F;
  font-weight: 700; font-variant-numeric: tabular-nums;
}
.mev-checks { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.3rem; }
.mev-check { display: flex; align-items: center; gap: 0.5rem; font-size: 0.875rem; cursor: pointer; }
.mev-check.is-auto { cursor: default; }
.mev-check input { width: 1rem; height: 1rem; accent-color: #2F4A2F; }
.mev-check small { color: var(--subtle); font-size: 0.75rem; }
.mev-sessions {
  display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem;
  margin-top: 0.75rem; padding-top: 0.7rem; border-top: 1px solid #EFEADC;
  font-size: 0.875rem;
}
.mev-sessions label { font-weight: 600; }
.mev-input {
  width: 5rem; padding: 0.4rem 0.5rem; text-align: center;
  border: 1px solid var(--line); border-radius: 0.5rem; font: inherit;
}
.mev-input:focus { outline: none; border-color: #5F7E45; box-shadow: 0 0 0 3px rgba(95, 126, 69, 0.22); }
.mev-of { color: var(--muted); }
.mev-hint { flex-basis: 100%; color: var(--subtle); font-size: 0.75rem; }
.mev-warn { margin: 0.6rem 0 0; padding: 0.45rem 0.6rem; border-radius: 0.5rem; background: #FAE9E0; color: #6E2B22; font-size: 0.8125rem; }
.mev-muted { color: var(--subtle); font-size: 0.8125rem; margin: 0.25rem 0; }
.mev-rule { color: var(--subtle); font-size: 0.75rem; margin: 0.6rem 0 0; line-height: 1.4; }
.mev-goal-sum { display: flex; flex-wrap: wrap; gap: 0.35rem 0.75rem; font-size: 0.8125rem; font-weight: 600; margin-bottom: 0.5rem; }
.g-ok { color: #4E7A3A; } .g-part { color: #A0661D; } .g-not { color: #B0533F; }
.mev-goals { margin: 0; padding-left: 1.1rem; display: grid; gap: 0.35rem; font-size: 0.8125rem; }
.mev-goals li { line-height: 1.35; }
.mev-goal-text { overflow-wrap: anywhere; }
.mev-goal-st { margin-left: 0.4rem; font-weight: 600; white-space: nowrap; }
.mev-goal-st.st-achieved { color: #4E7A3A; } .mev-goal-st.st-partial { color: #A0661D; }
.mev-goal-st.st-not, .mev-goal-st.st-none { color: #B0533F; }
.mev-formula { font-size: 0.9375rem; font-variant-numeric: tabular-nums; }
.mev-level { margin: 0.35rem 0; font-weight: 700; color: #2F4A2F; }
.mev-options { display: grid; gap: 0.4rem; }
.mev-option {
  display: flex; flex-direction: column; align-items: flex-start; gap: 0.1rem;
  padding: 0.55rem 0.7rem; text-align: left;
  border: 1px solid var(--line); border-radius: 0.6rem; background: #fff;
  font: inherit; cursor: pointer;
}
.mev-option:disabled { cursor: default; }
.mev-option.is-on { border-color: #2F4A2F; background: #EEF4E2; box-shadow: inset 0 0 0 1px #2F4A2F; }
.mev-option-title { font-weight: 650; font-size: 0.875rem; }
.mev-option-hint { font-size: 0.75rem; color: var(--subtle); }
.mev-total {
  display: flex; align-items: center; gap: 1.25rem;
  margin-top: 0.875rem; padding: 0.9rem 1.1rem;
  border-radius: 0.875rem; border: 1px solid var(--line); background: var(--soft);
}
.mev-total.is-ok { background: #EEF4E2; border-color: #C9DBB2; }
.mev-total.is-bad { background: #FAE9E0; border-color: #F3D8CE; }
.mev-total-k { display: flex; flex-direction: column; align-items: center; min-width: 6.5rem; }
.mev-total-label { font-size: 0.6875rem; letter-spacing: 0.04em; text-transform: uppercase; color: var(--subtle); white-space: nowrap; }
.mev-total-value { font-family: "Lora", Georgia, serif; font-size: 2.25rem; font-weight: 700; line-height: 1.1; }
.mev-total-text { display: flex; flex-direction: column; gap: 0.15rem; font-weight: 700; font-size: 1.0625rem; }
.mev-total-text small { font-weight: 500; font-size: 0.8125rem; color: var(--subtle); }
@media (max-width: 47.9375rem) {
  .mev-grid { grid-template-columns: minmax(0, 1fr); }
  .mev-total { gap: 0.9rem; }
  .mev-total-k { min-width: 5.5rem; }
}
</style>
