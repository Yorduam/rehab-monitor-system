<template>
  <div class="tf">
    <h2>Подтвердите вход</h2>

    <div class="tf-cert" :class="{ 'is-muted': !cert.thumbprint }">
      <div class="tf-cert-ic" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
      </div>
      <div class="tf-cert-body">
        <div class="tf-cert-name">{{ cert.subject || 'Сертификат учётной записи' }}</div>
        <div class="tf-cert-meta">
          <template v-if="cert.thumbprint">
            <span :title="cert.thumbprint">Отпечаток …{{ shortThumb }}</span>
            <span v-if="cert.validTo"> · до {{ formatDate(cert.validTo) }}</span>
          </template>
          <span v-else-if="phase === 'plugin-missing'">Нужен КриптоПро ЭЦП Browser plug-in</span>
          <span v-else>Загрузка…</span>
        </div>
      </div>
    </div>

    <div class="tf-status" role="status" aria-live="polite">
      <p v-if="statusText" class="tf-status-text" :class="'is-' + statusTone">{{ statusText }}</p>
    </div>

    <button type="button" class="btn-primary" :disabled="!primary.action" @click="primary.action?.()">
      {{ primary.label }}
    </button>

    <p class="tf-hint">При необходимости введите PIN-код от электронной подписи в появившемся окне КриптоПро.</p>

    <button type="button" class="tf-link" :disabled="phase === 'verifying'" @click="cancel">
      Войти под другой учётной записью
    </button>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useAuthStore } from '../stores/auth';
import { checkPlugin, listCertificates, signChallenge, CryptoProError } from '../utils/cryptoPro';

const auth = useAuthStore();

const BACK_TO_LOGIN = new Set(['MFA_SESSION_EXPIRED', 'ACCOUNT_LOCKED', 'TWOFA_NOT_BOUND', 'CERT_EXPIRED']);
const SIGN_LABEL = 'Войти с электронной подписью';
const EXPIRED_TEXT = 'Время подтверждения истекло';

let challenge = null;
let deadline = 0;
let expiryTimer = null;

const cert = ref({ subject: '', thumbprint: '', validTo: null });
const phase = ref('loading');
const statusText = ref('');
const statusTone = ref('info');

const shortThumb = computed(() => cert.value.thumbprint.slice(-8).replace(/(.{4})(.{4})/, '$1 $2'));

const primary = computed(() => {
  switch (phase.value) {
    case 'ready': return { label: SIGN_LABEL, action: sign };
    case 'signing': return { label: 'Ожидаем подпись…', action: null };
    case 'verifying': return { label: 'Проверяем подпись…', action: null };
    case 'retry': return { label: 'Повторить', action: begin };
    case 'plugin-missing':
    case 'cert-missing': return { label: 'Проверить снова', action: recheck };
    default: return { label: SIGN_LABEL, action: null };
  }
});

const formatDate = (iso) => new Date(iso).toLocaleDateString('ru-RU');

const say = (text, tone = 'info') => {
  statusText.value = text;
  statusTone.value = tone;
};

const clearExpiry = () => {
  if (expiryTimer) clearTimeout(expiryTimer);
  expiryTimer = null;
};

const dropChallenge = () => {
  clearExpiry();
  challenge = null;
  deadline = 0;
};

const isExpired = () => deadline > 0 && Date.now() >= deadline;

function showExpired() {
  dropChallenge();
  phase.value = 'retry';
  say(EXPIRED_TEXT, 'warn');
}

function armExpiry(ttlSeconds) {
  clearExpiry();
  deadline = Date.now() + ttlSeconds * 1000;
  expiryTimer = setTimeout(() => {
    expiryTimer = null;
    if (phase.value !== 'signing' && phase.value !== 'verifying') showExpired();
  }, ttlSeconds * 1000);
}

const onVisible = () => {
  if (!document.hidden && isExpired() && phase.value !== 'signing' && phase.value !== 'verifying') showExpired();
};

const serverError = (err) => ({
  code: err?.response?.data?.code || '',
  message: err?.response?.data?.message || 'Сервер недоступен. Проверьте подключение и повторите.'
});

async function findCertificate() {
  const current = challenge;
  say('Ищем ключ электронной подписи…');
  try {
    const certs = await listCertificates();
    if (challenge !== current) return;
    if (certs.some((c) => c.thumbprint === cert.value.thumbprint)) {
      phase.value = 'ready';
      say(`Ключ найден. Нажмите «${SIGN_LABEL}».`);
    } else {
      phase.value = 'cert-missing';
      say('Вставьте токен с привязанным сертификатом и нажмите «Проверить снова». Другим сертификатом войти нельзя.', 'warn');
    }
  } catch (err) {
    if (challenge !== current) return;
    const e = err instanceof CryptoProError ? err : new CryptoProError('PLUGIN_MISSING');
    phase.value = e.code === 'PLUGIN_MISSING' ? 'plugin-missing' : 'cert-missing';
    say(e.message, 'error');
  }
}

async function begin() {
  dropChallenge();
  phase.value = 'loading';
  say('Проверяем КриптоПро ЭЦП Browser plug-in…');
  try {
    await checkPlugin();
  } catch (err) {
    const e = err instanceof CryptoProError ? err : new CryptoProError('PLUGIN_MISSING');
    phase.value = 'plugin-missing';
    say(e.message, 'error');
    return;
  }
  say('Подготавливаем вход…');
  try {
    const data = await auth.startSecondFactor();
    challenge = data;
    cert.value = { subject: data.subject || '', thumbprint: String(data.thumbprint || '').toUpperCase(), validTo: data.validTo };
    armExpiry(Number(data.ttlSeconds) || 180);
  } catch (err) {
    const { code, message } = serverError(err);
    if (BACK_TO_LOGIN.has(code)) {
      await auth.cancelSecondFactor(message);
      return;
    }
    phase.value = 'retry';
    say(message, 'error');
    return;
  }
  await findCertificate();
}

async function recheck() {
  if (phase.value === 'plugin-missing' || !challenge || isExpired()) return begin();
  phase.value = 'loading';
  await findCertificate();
}

async function sign() {
  if (phase.value !== 'ready' || !challenge) return;
  if (isExpired()) return showExpired();
  const current = challenge;
  phase.value = 'signing';
  say('Подписываем…');
  let signature;
  try {
    signature = await signChallenge(current);
  } catch (err) {
    if (isExpired()) return showExpired();
    const e = err instanceof CryptoProError ? err : new CryptoProError('SIGN_FAILED');
    if (e.code === 'CERT_NOT_FOUND' || e.code === 'TOKEN_MISSING') phase.value = 'cert-missing';
    else if (e.code === 'PLUGIN_MISSING') phase.value = 'plugin-missing';
    else phase.value = 'ready';
    say(e.message, e.code === 'CANCELLED' ? 'warn' : 'error');
    return;
  }
  if (isExpired()) {
    signature = null;
    return showExpired();
  }

  phase.value = 'verifying';
  say('Проверяем подпись на сервере…');
  try {
    await auth.completeSecondFactor(current.challengeId, signature);
    dropChallenge();
  } catch (err) {
    const { code, message } = serverError(err);
    if (code === 'NONCE_EXPIRED') return showExpired();
    dropChallenge();
    if (BACK_TO_LOGIN.has(code)) {
      await auth.cancelSecondFactor(message);
      return;
    }
    phase.value = 'retry';
    say(message, 'error');
  } finally {
    signature = null;
  }
}

async function cancel() {
  dropChallenge();
  await auth.cancelSecondFactor();
}

onMounted(() => {
  document.addEventListener('visibilitychange', onVisible);
  begin();
});
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisible);
  dropChallenge();
});
</script>

<style scoped>
.tf { padding: 2rem; }
h2 {
  font-size: 1.5rem;
  margin-bottom: 1.25rem;
  color: var(--text-primary);
}
.tf-cert {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 0.875rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--bg-surface);
  min-height: 4rem;
}
.tf-cert.is-muted { opacity: 0.7; }
.tf-cert-ic {
  width: 2.25rem;
  height: 2.25rem;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--sage-50, #EEF4E2);
  color: var(--sage-700, #2F4A2F);
}
.tf-cert-ic svg { width: 1.1rem; height: 1.1rem; }
.tf-cert-body { min-width: 0; }
.tf-cert-name {
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--text-primary);
  overflow-wrap: anywhere;
}
.tf-cert-meta {
  font-size: 0.78rem;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.tf-status {
  min-height: 4.75rem;
  margin: 1rem 0 0.75rem;
}
.tf-status-text {
  font-size: 0.85rem;
  line-height: 1.4;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-sm, 6px);
}
.tf-status-text.is-info { color: var(--text-secondary); background: var(--bg-surface-sunken, #e6edf4); }
.tf-status-text.is-warn { color: var(--amber-text, #7a5900); background: var(--amber-soft, #fff0df); }
.tf-status-text.is-error { color: var(--red-text, #8b2f2f); background: var(--red-soft, #ffe9e6); }
.btn-primary {
  width: 100%;
  background: var(--btn-primary-bg);
  border: 1px solid var(--btn-primary-bg);
  color: var(--btn-primary-fg);
}
.btn-primary:hover:not(:disabled) {
  background: var(--btn-primary-bg-hover);
  border-color: var(--btn-primary-bg-hover);
}
.btn-primary:disabled {
  opacity: 0.65;
  cursor: not-allowed;
  transform: none;
}
.tf-hint {
  margin-top: 1rem;
  font-size: 0.78rem;
  color: var(--text-tertiary, #5a7d9a);
  line-height: 1.4;
}
.tf-link {
  display: block;
  margin: 0.75rem auto 0;
  background: none;
  border: none;
  padding: 0.25rem;
  color: var(--text-secondary);
  font-size: 0.85rem;
  text-decoration: underline;
  cursor: pointer;
}
.tf-link:disabled { opacity: 0.5; cursor: not-allowed; }
@media (max-width: 768px) {
  .tf { padding: 1.5rem 1.25rem; }
  .tf-status { min-height: 5.875rem; }
  .btn-primary { min-height: var(--tap, 2.75rem); font-size: 1rem; }
}
</style>
