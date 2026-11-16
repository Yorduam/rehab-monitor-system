<template>
  <div class="dm-overlay" @click.self="close">
    <div class="dm-modal" role="dialog" aria-modal="true">
      <div class="dm-head">
        <div class="dm-head-main">
          <span class="dm-kicker">{{ sheet?.kindTitle || 'Диагностика по МКФ' }}</span>
          <h2 class="dm-title">{{ recipientName }}</h2>
          <p class="dm-meta" v-if="assignment">
            {{ blockLabel }} · {{ formatDate(assignment.date) }}<template v-if="assignment.startTime"> · {{ hhmm(assignment.startTime) }}–{{ hhmm(assignment.endTime) }}</template>
          </p>
        </div>
        <button class="dm-x" @click="close" aria-label="Закрыть">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>

      <div v-if="loading" class="dm-loading"><div class="dm-spinner"></div></div>

      <template v-else-if="assignment">
        <div class="dm-body">
          <div class="dm-session" v-if="session && session.siblings.length > 1">
            <div class="dm-session-head">
              <div class="dm-session-label">Этапы комплексной диагностики</div>
              <span class="dm-live" title="Обновляется автоматически">
                <i class="dm-live-dot" aria-hidden="true"></i>онлайн
              </span>
            </div>
            <div class="dm-session-blocks">
              <button
                v-for="b in session.siblings"
                :key="b.id"
                type="button"
                class="dm-chip"
                :class="{
                  'dm-chip--me': b.id === assignment.id,
                  'dm-chip--done': b.blockStatus === 'completed',
                  'dm-chip--open': openSibling === b.id
                }"
                :disabled="b.id === assignment.id"
                @click="toggleSibling(b)"
              >
                <svg v-if="b.resultsHidden" class="dm-lock" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                {{ specialtyName(b) }}
                <span class="dm-chip-state">{{ b.blockStatus === 'completed' ? '✓' : '…' }}</span>
              </button>
            </div>

            <div v-if="activeSibling" class="dm-peer">
              <div class="dm-peer-head">
                <span class="dm-peer-name">{{ specialtyName(activeSibling) }}</span>
                <span class="dm-peer-who">{{ activeSibling.specialistName || 'Специалист' }}</span>
              </div>
              <div v-if="activeSibling.resultsHidden" class="dm-peer-lock">
                Результаты этого специалиста вам не видны — право на просмотр
                результатов других педагогов выдаёт администратор.
              </div>
              <template v-else>
                <template v-if="peerSummary">
                  <p class="dm-peer-line">Оценено категорий: <b>{{ peerSummary.filled }}</b> из {{ peerSummary.total }}</p>
                  <div class="dm-peer-sev" v-if="peerSummary.filled">
                    <span v-for="s in peerSummary.bySeverity" :key="s.value" class="dm-peer-sev-item" :class="'sev-' + s.value">
                      {{ s.value }} · {{ s.short }}: {{ s.count }}
                    </span>
                  </div>
                </template>
                <p v-else class="dm-peer-blank">{{ activeSibling.format === 'legacy' ? 'Бланк в прежнем формате (до МКФ).' : 'Специалист ещё не внёс оценки.' }}</p>
                <p v-if="peerComment" class="dm-peer-comment">{{ peerComment }}</p>
              </template>
            </div>

            <div v-if="session.fullyCompleted" class="dm-fully">
              Диагностика полностью завершена всеми специалистами.
            </div>
          </div>

          <div v-if="hideOwnBlock" class="dm-notice dm-notice--info">
            Заполнение — во вкладке <strong>«Диагностика»</strong>. Здесь показан ход этапов.
          </div>

          <template v-else>
            <div v-if="!data.canEdit" class="dm-notice dm-notice--lock">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              Это блок другого специалиста. Вы можете просматривать, но редактировать может только назначенный специалист.
            </div>
            <div v-else-if="assignment.blockStatus === 'completed'" class="dm-notice dm-notice--done">
              Этап сдан. Чтобы внести изменения — верните его в работу.
            </div>
            <div v-else-if="sheet?.locked" class="dm-notice dm-notice--done">{{ sheet.locked }}</div>

            <div class="dm-block">
              <div class="dm-block-head">
                <span class="dm-block-name">{{ blockTitle }}</span>
                <span v-if="sheet?.baselineDate" class="dm-block-avg">Сравнение с первичной от {{ ruDate(sheet.baselineDate) }}</span>
              </div>

              <div v-if="legacy" class="dm-notice dm-notice--done">
                Бланк заполнен в прежнем формате (до перехода на МКФ).
                <button v-if="editableRaw" type="button" class="dm-btn dm-btn--secondary dm-inline-btn" @click="restartAsMkf">Заполнить заново по МКФ</button>
              </div>
              <MkfSheet
                v-else-if="sheet?.profileKey"
                v-model="form"
                :profile-key="sheet.profileKey"
                :age-group="sheet.ageGroup"
                :kind="sheet.kind"
                :baseline="sheet.baseline"
                :readonly="!editable"
              />
              <div v-else class="dm-nb">У направления не указан профиль — бланк МКФ не к чему привязать.</div>

              <ul v-if="errors.length" class="dm-errors" role="alert">
                <li v-for="(e, i) in errors" :key="i">{{ e }}</li>
              </ul>
            </div>
          </template>
        </div>

        <div class="dm-foot">
          <div class="dm-foot-status">
            <span class="dm-status-pill" :class="statusClass">{{ statusLabel }}</span>
          </div>
          <div class="dm-foot-actions">
            <button class="dm-btn dm-btn--ghost" @click="close">Закрыть</button>
            <template v-if="data.canEdit && !hideOwnBlock && !sessionClosed">
              <template v-if="assignment.blockStatus === 'completed'">
                <button class="dm-btn dm-btn--secondary" :disabled="saving" @click="reopen">Вернуть в работу</button>
              </template>
              <template v-else-if="!legacy">
                <button class="dm-btn dm-btn--secondary" :disabled="saving" @click="saveDraft">Сохранить черновик</button>
                <button class="dm-btn dm-btn--primary" :disabled="saving" @click="completeStage">Сдать этап</button>
              </template>
            </template>
          </div>
        </div>
      </template>

      <div v-else class="dm-loading"><p>Не удалось загрузить назначение.</p></div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';
import api from '../api';
import { useAuthStore } from '../stores/auth';
import { fullName } from '../utils/recipient';
import { notifySaved } from '../utils/toast';
import { useScrollLock } from '../utils/scrollLock';
import MkfSheet from './MkfSheet.vue';
import {
  MKF_SCALE, PROFILE_LABELS, PROFILE_TITLES, isMkfResults, emptyMkfResults, completionErrors, blockProgress, profileLabel
} from '../utils/mkf';

useScrollLock();

const authStore = useAuthStore();
const hideOwnBlock = computed(() => authStore.isTeacher);

const POLL_MS = 15000;

const props = defineProps({
  assignmentId: { type: [Number, String], required: true }
});
const emit = defineEmits(['close', 'updated']);

const loading = ref(true);
const saving = ref(false);
const data = reactive({ canEdit: false });
const assignment = ref(null);
const session = ref(null);
const sheet = ref(null);
const form = ref(null);
const legacy = ref(false);
const errors = ref([]);
const openSibling = ref(null);
let poller = null;

const profileKey = computed(() => assignment.value?.direction?.profileKey || '');
const blockLabel = computed(() => PROFILE_LABELS[profileKey.value] || assignment.value?.direction?.name || profileLabel(profileKey.value));
const blockTitle = computed(() => PROFILE_TITLES[profileKey.value] || assignment.value?.direction?.name || 'Бланк МКФ');
const recipientName = computed(() => assignment.value?.recipient ? fullName(assignment.value.recipient) : 'Реабилитант');
const sessionClosed = computed(() => !!sheet.value?.locked && assignment.value?.blockStatus !== 'completed');
const editableRaw = computed(() => data.canEdit && assignment.value?.blockStatus !== 'completed' && !sheet.value?.locked);
const editable = computed(() => editableRaw.value && !legacy.value);

const statusLabel = computed(() => (assignment.value?.blockStatus === 'completed' ? 'Этап сдан' : 'В работе'));
const statusClass = computed(() => (assignment.value?.blockStatus === 'completed' ? 'is-done' : 'is-progress'));

const activeSibling = computed(() => session.value?.siblings?.find((b) => b.id === openSibling.value) || null);
const peerSummary = computed(() => {
  const b = activeSibling.value;
  if (!b || b.resultsHidden || !isMkfResults(b.results)) return null;
  const pk = b.profileKey || b.direction?.profileKey;
  const progress = blockProgress(pk, b.results, b.results.ageGroup);
  const values = Object.values(b.results.scores || {});
  return {
    ...progress,
    bySeverity: MKF_SCALE.map((s) => ({ ...s, count: values.filter((v) => v === s.value).length })).filter((s) => s.count)
  };
});
const peerComment = computed(() => {
  const b = activeSibling.value;
  if (!b || b.resultsHidden) return '';
  return b.results?.comment || b.comment || '';
});
const toggleSibling = (b) => {
  if (b.id === assignment.value?.id) return;
  openSibling.value = openSibling.value === b.id ? null : b.id;
};

const load = async (silent = false) => {
  if (!silent) loading.value = true;
  try {
    const { data: res } = await api.get(`/schedule/assignments/${props.assignmentId}`);
    assignment.value = res.assignment;
    session.value = res.session;
    sheet.value = res.sheet || null;
    data.canEdit = res.canEdit;
    if (silent) return;
    const stored = res.assignment.results;
    legacy.value = !!stored && !isMkfResults(stored);
    form.value = isMkfResults(stored) ? JSON.parse(JSON.stringify(stored)) : emptyMkfResults(res.sheet?.ageGroup || null);
    errors.value = [];
  } catch (err) {
    console.error(err);
    if (!silent) assignment.value = null;
  } finally {
    if (!silent) loading.value = false;
  }
};

const restartAsMkf = () => {
  legacy.value = false;
  form.value = emptyMkfResults(sheet.value?.ageGroup || null);
};

const withBaselineGoals = (value) => {
  const base = sheet.value?.baseline?.goals || [];
  if (sheet.value?.kind !== 'final' || !base.length) return value;
  const status = new Map((value.goals || []).map((g) => [g.id, g.status || null]));
  return { ...value, goals: base.map((g) => ({ id: g.id, text: g.text, status: status.get(g.id) || null })) };
};

const failure = (err, fallback) => {
  const payload = err?.response?.data || {};
  errors.value = payload.errors?.length ? payload.errors : [payload.message || fallback];
};

const saveDraft = async () => {
  saving.value = true;
  errors.value = [];
  try {
    await api.patch(`/schedule/assignments/${props.assignmentId}`, { results: form.value });
    emit('updated');
    await load();
    notifySaved('Черновик бланка сохранён');
  } catch (err) {
    failure(err, 'Не удалось сохранить');
  } finally {
    saving.value = false;
  }
};

const completeStage = async () => {
  form.value = withBaselineGoals(form.value);
  const local = completionErrors(sheet.value?.profileKey, form.value, { kind: sheet.value?.kind, ageGroup: sheet.value?.ageGroup });
  if (local.length) {
    errors.value = local;
    return;
  }
  saving.value = true;
  errors.value = [];
  try {
    await api.post(`/schedule/assignments/${props.assignmentId}/complete`, { results: form.value });
    emit('updated');
    await load();
    notifySaved('Этап сдан, бланк зафиксирован');
  } catch (err) {
    failure(err, 'Не удалось сдать этап');
  } finally {
    saving.value = false;
  }
};

const reopen = async () => {
  saving.value = true;
  errors.value = [];
  try {
    await api.post(`/schedule/assignments/${props.assignmentId}/reopen`);
    emit('updated');
    await load();
    notifySaved('Этап снова открыт для редактирования');
  } catch (err) {
    failure(err, 'Не удалось изменить статус');
  } finally {
    saving.value = false;
  }
};

const specialtyName = (b) => {
  const pk = b.profileKey || b.direction?.profileKey;
  return PROFILE_LABELS[pk] || b.direction?.name || profileLabel(pk);
};

const close = () => emit('close');

const hhmm = (t) => (t ? String(t).slice(0, 5) : '');
const ruDate = (v) => {
  const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};
const MONTHS = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const formatDate = (d) => {
  if (!d) return '';
  const [y, m, day] = String(d).split('-');
  return `${parseInt(day, 10)} ${MONTHS[parseInt(m, 10) - 1]} ${y}`;
};

onMounted(async () => {
  await load();
  poller = setInterval(() => {
    if (!saving.value) load(true);
  }, POLL_MS);
});
onUnmounted(() => { if (poller) clearInterval(poller); });
</script>

<style scoped>
.dm-overlay {
  position: fixed; inset: 0; z-index: 1000;
  background: rgba(17, 34, 17, 0.45);
  display: flex; align-items: flex-start; justify-content: center;
  padding: 2.5rem 1rem; overflow-y: auto;
  font-family: 'Inter', system-ui, sans-serif;
}
.dm-modal {
  background: #F7F4ED;
  width: 100%; max-width: 780px;
  border-radius: 1.1rem;
  border: 1px solid #E4DECF;
  box-shadow: 0 24px 60px rgba(17,34,17,0.28);
  overflow: hidden;
}
.dm-head {
  display: flex; align-items: flex-start; justify-content: space-between;
  gap: 1rem; padding: 1.25rem 1.4rem 1.1rem;
  background: #FFFFFF; border-bottom: 1px solid #EFEADC;
}
.dm-kicker {
  font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.12em;
  color: #B0533F; font-weight: 600;
}
.dm-title {
  font-family: 'Lora', Georgia, serif; font-size: 1.35rem;
  color: #0F140F; margin: 0.2rem 0 0.15rem;
}
.dm-meta { font-size: 0.85rem; color: #6E7368; margin: 0; }
.dm-x {
  background: none; border: none; color: #6E7368; cursor: pointer;
  padding: 0.3rem; border-radius: 0.5rem; flex-shrink: 0;
}
.dm-x:hover { background: #F3EEE4; color: #131713; }

.dm-loading { padding: 3rem; text-align: center; color: #4F564A; }
.dm-spinner {
  width: 36px; height: 36px; margin: 0 auto;
  border: 4px solid rgba(95,126,69,0.2); border-top-color: #3F6E3F;
  border-radius: 50%; animation: dmspin 0.8s linear infinite;
}
@keyframes dmspin { to { transform: rotate(360deg); } }

.dm-body { padding: 1.25rem 1.4rem; }

.dm-session {
  background: #FFFFFF; border: 1px solid #E4DECF; border-radius: 0.85rem;
  padding: 0.85rem 1rem; margin-bottom: 1.1rem;
}
.dm-session-label {
  font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em;
  color: #6E7368; font-weight: 600; margin-bottom: 0.55rem;
}
.dm-session-head { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; }
.dm-live { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.68rem; color: #8A8F82; margin-bottom: 0.55rem; }
.dm-live-dot { width: 6px; height: 6px; border-radius: 50%; background: #5F7E45; animation: dmPulse 1.8s ease-in-out infinite; }
@keyframes dmPulse { 0%,100% { opacity: 1; } 50% { opacity: 0.25; } }

.dm-session-blocks { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.dm-chip {
  display: inline-flex; align-items: center; gap: 0.35rem;
  font-size: 0.78rem; padding: 0.28rem 0.6rem; border-radius: 999px;
  background: #F3EEE4; color: #4F564A; border: 1px solid #E4DECF;
  font-family: inherit; cursor: pointer;
  transition: border-color 0.12s, background 0.12s;
}
.dm-chip:disabled { cursor: default; }
.dm-chip:not(:disabled):hover { border-color: #5F7E45; }
.dm-chip--me { background: #EEF4E2; color: #2F4A2F; border-color: #CBDDB4; font-weight: 600; }
.dm-chip--done { background: #E0EBD1; color: #234623; }
.dm-chip--open { border-color: #5F7E45; box-shadow: 0 0 0 2px rgba(95,126,69,0.18); }
.dm-lock { opacity: 0.6; }
.dm-chip-state { font-weight: 700; }

.dm-peer {
  margin-top: 0.75rem; padding: 0.75rem 0.85rem;
  border: 1px solid #E4DECF; border-radius: 0.7rem; background: #FBF9F3;
}
.dm-peer-head { display: flex; align-items: baseline; gap: 0.5rem; margin-bottom: 0.55rem; flex-wrap: wrap; }
.dm-peer-name { font-weight: 600; font-size: 0.88rem; color: #0F140F; }
.dm-peer-who { font-size: 0.76rem; color: #6E7368; }
.dm-peer-lock {
  padding: 0.5rem 0.65rem; border-radius: 0.5rem;
  background: #FAE9E0; color: #8A3A28; font-size: 0.8rem; line-height: 1.45;
}
.dm-peer-line { margin: 0 0 0.4rem; font-size: 0.82rem; color: #4F564A; }
.dm-peer-sev { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.dm-peer-sev-item { font-size: 0.75rem; font-weight: 600; padding: 0.2rem 0.5rem; border-radius: 999px; background: #F3EEE4; color: #4F564A; }
.dm-peer-sev-item.sev-0 { background: #E6F0DA; color: #4E7A3A; }
.dm-peer-sev-item.sev-1 { background: #EEF0D2; color: #6F7F2C; }
.dm-peer-sev-item.sev-2 { background: #F8E8CC; color: #A0661D; }
.dm-peer-sev-item.sev-3 { background: #F6DDD3; color: #B0533F; }
.dm-peer-sev-item.sev-4 { background: #EFD0C8; color: #7A2A20; }
.dm-peer-blank { margin: 0; font-size: 0.81rem; color: #8A8F82; font-style: italic; }
.dm-peer-comment {
  margin: 0.55rem 0 0; padding: 0.5rem 0.65rem; border-radius: 0.5rem;
  background: #fff; border: 1px solid #EFEADC;
  font-size: 0.82rem; color: #4F564A; line-height: 1.5; white-space: pre-wrap;
}
.dm-fully {
  margin-top: 0.7rem; padding: 0.55rem 0.7rem; border-radius: 0.6rem;
  background: #E0EBD1; color: #234623; font-size: 0.82rem; font-weight: 500;
}

.dm-notice {
  display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem;
  padding: 0.65rem 0.85rem; border-radius: 0.7rem; margin-bottom: 1rem;
  font-size: 0.83rem;
}
.dm-notice--lock { background: #FAE9E0; color: #8A3A28; }
.dm-notice--done { background: #F3EEE4; color: #4F564A; }
.dm-notice--info { background: #ECF1E7; color: #3F6E3F; }
.dm-inline-btn { padding: 0.35rem 0.75rem; font-size: 0.8rem; }

.dm-block {
  background: #FFFFFF; border: 1px solid #E4DECF; border-radius: 0.9rem;
  padding: 1.05rem 1.1rem;
}
.dm-block-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.35rem 0.75rem; margin-bottom: 0.9rem; }
.dm-block-name { font-family: 'Lora', Georgia, serif; font-size: 1.05rem; color: #0F140F; font-weight: 600; }
.dm-block-avg { font-size: 0.78rem; color: #6E7368; }
.dm-nb { color: #6E7368; font-size: 0.85rem; }
.dm-errors {
  margin: 0.9rem 0 0; padding: 0.6rem 0.9rem 0.6rem 1.6rem; border-radius: 0.6rem;
  background: #FAE9E0; color: #6E2B22; font-size: 0.82rem;
}

.dm-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 1rem;
  padding: 1rem 1.4rem; background: #FFFFFF; border-top: 1px solid #EFEADC;
  flex-wrap: wrap;
}
.dm-status-pill {
  font-size: 0.78rem; font-weight: 600; padding: 0.3rem 0.7rem; border-radius: 999px;
}
.dm-status-pill.is-done { background: #E0EBD1; color: #234623; }
.dm-status-pill.is-progress { background: #F3EEE4; color: #4F564A; }
.dm-foot-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.dm-btn {
  padding: 0.55rem 1rem; border-radius: 0.65rem; font-weight: 600;
  font-size: 0.86rem; cursor: pointer; border: 1px solid transparent;
  font-family: inherit; transition: background 0.14s, transform 0.14s;
}
.dm-btn:disabled { opacity: 0.6; cursor: default; }
.dm-btn--ghost { background: transparent; border-color: #D6CFBE; color: #4F564A; }
.dm-btn--ghost:hover { background: #F3EEE4; }
.dm-btn--secondary { background: #F3EEE4; border-color: #D6CFBE; color: #131713; }
.dm-btn--secondary:hover:not(:disabled) { background: #E9E2D3; }
.dm-btn--primary { background: #2F4A2F; color: #FFFFFF; }
.dm-btn--primary:hover:not(:disabled) { background: #24391F; transform: translateY(-1px); }

@media (max-width: 768px) {
  .dm-overlay { padding: 0; align-items: stretch; overflow: hidden; }
  .dm-modal {
    max-width: none;
    height: calc(100dvh - var(--kb));
    border-radius: 0;
    border: none;
    display: flex;
    flex-direction: column;
    padding-left: var(--safe-left);
    padding-right: var(--safe-right);
  }
  .dm-head { padding: calc(1rem + var(--safe-top)) 1rem 1rem; flex: 0 0 auto; }
  .dm-body {
    padding: 1rem;
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
  }
  .dm-block { padding: 0.8rem; }
  .dm-foot {
    flex: 0 0 auto;
    padding: 0.875rem 1rem calc(0.875rem + var(--safe-bottom));
    flex-direction: column;
    align-items: stretch;
  }
  .dm-foot-actions { width: 100%; }
  .dm-foot-actions > * { flex: 1 1 auto; }
}
</style>
