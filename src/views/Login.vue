<template>
  <div class="lg">
    <LeafBackdrop
      :z="0"
      paper
      :lines="false"
      glow="30% 40%"
      branch-left="34%"
      branch-size="clamp(15rem, 19vw, 21rem)"
      mobile-branch-left="-2.5rem"
    />

    <main class="lg-wrap">
      <section class="lg-hero">
        <p class="lg-eyebrow">ЦСИ Дианы Гурцкая</p>
        <h1 class="lg-title">
          <span class="lg-sr">Добро пожаловать</span>
          <span class="lg-word" aria-hidden="true"><span v-for="(ch, i) in TITLE_TOP" :key="'t' + i" class="lg-ch" :style="{ '--i': i }">{{ ch }}</span></span>
          <em class="lg-word" aria-hidden="true"><span v-for="(ch, i) in TITLE_BOTTOM" :key="'b' + i" class="lg-ch" :style="{ '--i': i + TITLE_TOP.length }">{{ ch }}</span></em>
        </h1>
        <span class="lg-rule" aria-hidden="true"></span>
        <p class="lg-lead">Система сопровождения реабилитантов: от первичной диагностики до оценки результата курса.</p>
      </section>

      <span class="lg-divider" aria-hidden="true"></span>

      <div class="lg-brand">
        <div class="lg-mark" aria-hidden="true">Ц</div>
        <div>
          <div class="lg-brand-name">ERP-Реабилитация</div>
          <div class="lg-brand-sub">ЦСИ Дианы Гурцкая</div>
        </div>
      </div>

      <section class="lg-side">
        <Transition name="lg-swap" mode="out-in">
          <div v-if="authStore.awaitingSecondFactor || authStore.awaitingEnrollment" key="step" class="lg-step">
            <TwoFactorStep v-if="authStore.awaitingSecondFactor" />
            <TwoFactorEnroll v-else />
          </div>

          <form v-else key="form" class="lg-form" aria-label="Вход в систему ERP-Реабилитация" @submit.prevent="handleLogin">
            <p v-if="authStore.notice" class="lg-notice" role="status">{{ authStore.notice }}</p>

            <label class="lg-label" for="login-email">Email</label>
            <div class="lg-field">
              <svg class="lg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>
              <input
                id="login-email"
                type="email"
                v-model="email"
                placeholder="example@mail.ru"
                required
                inputmode="email"
                autocomplete="username"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                enterkeyhint="next"
              />
            </div>

            <label class="lg-label" for="login-password">Пароль</label>
            <div class="lg-field lg-field--password">
              <svg class="lg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>
              <input
                id="login-password"
                :type="showPassword ? 'text' : 'password'"
                v-model="password"
                placeholder="••••••••"
                required
                autocomplete="current-password"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                enterkeyhint="go"
              />
              <button
                type="button"
                class="lg-eye"
                :aria-label="showPassword ? 'Скрыть пароль' : 'Показать пароль'"
                :title="showPassword ? 'Скрыть пароль' : 'Показать пароль'"
                :aria-pressed="showPassword"
                aria-controls="login-password"
                @mousedown.prevent
                @click="showPassword = !showPassword"
              >
                <svg v-if="showPassword" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2"/><path d="M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>

            <button type="submit" class="lg-submit" :disabled="loading">
              {{ loading ? 'Вход...' : 'Войти' }}
              <svg v-if="!loading" class="lg-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
            </button>
            <p v-if="error" class="lg-error" role="alert">{{ error }}</p>
          </form>
        </Transition>
      </section>
    </main>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import TwoFactorStep from '../components/TwoFactorStep.vue';
import TwoFactorEnroll from '../components/TwoFactorEnroll.vue';
import LeafBackdrop from '../components/LeafBackdrop.vue';

const TITLE_TOP = [...'Добро'];
const TITLE_BOTTOM = [...'пожаловать'];

const authStore = useAuthStore();
const email = ref('');
const password = ref('');
const showPassword = ref(false);
const loading = ref(false);
const error = ref('');

const handleLogin = async () => {
  loading.value = true;
  error.value = '';
  try {
    await authStore.login(email.value, password.value);
    password.value = '';
    showPassword.value = false;
  } catch (err) {
    error.value = err.response?.data?.message || 'Ошибка входа. Проверьте данные.';
  } finally {
    loading.value = false;
  }
};
</script>

<style scoped>
.lg {
  position: relative;
  min-height: 100vh;
  min-height: 100dvh;
  color: #1A211A;
}

.lg-wrap {
  position: relative;
  z-index: 1;
  min-height: 100vh;
  min-height: 100dvh;
  max-width: 84rem;
  margin: 0 auto;
  padding: 3rem 6rem;
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) 1px minmax(0, 1fr);
  grid-template-rows: auto auto;
  grid-template-areas:
    "hero divider brand"
    "hero divider side";
  column-gap: 4.5rem;
  align-content: center;
}

.lg-hero { grid-area: hero; align-self: center; min-width: 0; }
.lg-eyebrow {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #5F7E45;
}
.lg-title {
  margin: 1.25rem 0 1.5rem;
  font-family: var(--font-serif);
  font-size: clamp(3.25rem, 5.2vw, 4.75rem);
  font-weight: 500;
  line-height: 1.02;
  letter-spacing: -0.02em;
  color: #16241A;
}
.lg-title em {
  display: block;
  font-style: italic;
  color: #5F7E45;
}
.lg-word { display: block; }
.lg-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.lg-ch {
  display: inline-block;
  opacity: 0;
  transform: translateX(-0.18em);
  filter: blur(6px);
  animation: lgLetter 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) forwards;
  animation-delay: calc(0.15s + var(--i) * 0.055s);
}
@keyframes lgLetter {
  to { opacity: 1; transform: none; filter: blur(0); }
}
.lg-rule {
  display: block;
  width: 4rem;
  height: 2px;
  margin-bottom: 1.25rem;
  background: #5F7E45;
  transform-origin: 0 50%;
  transform: scaleX(0);
  animation: lgRule 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) 1.05s forwards;
}
@keyframes lgRule {
  to { transform: scaleX(1); }
}
@keyframes lgFade {
  to { opacity: 1; }
}
.lg-swap-enter-active,
.lg-swap-leave-active { transition: opacity 0.3s ease, transform 0.3s ease; }
.lg-swap-enter-from { opacity: 0; transform: translateY(8px); }
.lg-swap-leave-to { opacity: 0; transform: translateY(-6px); }
@media (prefers-reduced-motion: reduce) {
  .lg-ch {
    transform: none;
    filter: none;
    animation-name: lgFade;
    animation-duration: 0.5s;
    animation-timing-function: ease;
  }
  .lg-rule {
    transform: none;
    opacity: 0;
    animation: lgFade 0.5s ease 1.05s forwards;
  }
  .lg-swap-enter-from,
  .lg-swap-leave-to { transform: none; }
}
.lg-lead {
  margin: 0;
  max-width: 27rem;
  font-size: 1.0625rem;
  line-height: 1.65;
  color: #4F564A;
}

.lg-divider {
  grid-area: divider;
  width: 1px;
  align-self: stretch;
  margin: 1rem 0;
  background: #E4DECF;
}

.lg-brand {
  grid-area: brand;
  align-self: end;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 2.25rem;
}
.lg-mark {
  flex: none;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.75rem;
  display: grid;
  place-items: center;
  background: linear-gradient(155deg, #5F7E45 0%, #1E2F1E 100%);
  color: #F3F6EA;
  font-family: var(--font-serif);
  font-size: 1.375rem;
  font-weight: 500;
  box-shadow: 0 10px 22px -12px rgba(30, 47, 30, 0.6);
}
.lg-brand-name {
  font-family: var(--font-serif);
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.2;
}
.lg-brand-sub {
  margin-top: 0.125rem;
  font-size: 0.8125rem;
  color: #6E7368;
}

.lg-side {
  grid-area: side;
  align-self: start;
  width: 100%;
  max-width: 28rem;
  min-width: 0;
}
.lg-step {
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(228, 222, 207, 0.85);
  border-radius: 1.25rem;
  overflow: hidden;
  box-shadow: 0 2px 4px rgba(30, 47, 30, 0.04), 0 30px 60px -36px rgba(30, 47, 30, 0.4);
}

.lg-notice {
  margin: 0 0 1.25rem;
  padding: 0.6rem 0.8rem;
  border-radius: 0.7rem;
  background: #FBF1DD;
  color: #6F4514;
  font-size: 0.85rem;
  line-height: 1.4;
}
.lg-label {
  display: block;
  margin-bottom: 0.15rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #4F564A;
}
.lg-field {
  position: relative;
  margin-bottom: 1.4rem;
}
.lg-icon {
  position: absolute;
  left: 0;
  top: 50%;
  width: 1.125rem;
  height: 1.125rem;
  transform: translateY(-50%);
  color: #9A9D93;
  pointer-events: none;
  transition: color 0.15s ease;
}
.lg-field input {
  width: 100%;
  height: 3rem;
  padding: 0 0 0 2rem;
  border: none;
  border-bottom: 1.5px solid #D6CFBE;
  border-radius: 0;
  background: transparent;
  color: #1A211A;
  font: inherit;
  font-size: 0.9375rem;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.lg-field--password input { padding-right: 3rem; }
.lg-field input::placeholder { color: #A7AA9F; }
.lg-field input:hover { border-bottom-color: #BDB5A1; }
.lg-field input:focus {
  outline: none;
  border-bottom-color: #5F7E45;
  box-shadow: 0 1.5px 0 0 #5F7E45;
}
.lg-field input:-webkit-autofill,
.lg-field input:-webkit-autofill:focus {
  -webkit-text-fill-color: #1A211A;
  transition: background-color 600000s 0s;
}
.lg-field:focus-within .lg-icon { color: #2F4A2F; }

.lg-eye {
  position: absolute;
  right: -0.5rem;
  top: 50%;
  width: 2.75rem;
  height: 2.75rem;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  padding: 0;
  border: none;
  border-radius: 0.65rem;
  background: none;
  color: #7D8276;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease;
}
.lg-eye svg { width: 1.25rem; height: 1.25rem; }
@media (hover: hover) {
  .lg-eye:hover { color: #2F4A2F; background: rgba(95, 126, 69, 0.08); }
}
.lg-eye:focus-visible { outline: 2px solid #5F7E45; outline-offset: 1px; }
.lg-eye[aria-pressed="true"] { color: #2F4A2F; }

.lg-submit {
  width: 100%;
  height: 3.1rem;
  margin-top: 0.75rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  border: none;
  border-radius: 999px;
  background: linear-gradient(155deg, #3B5A36 0%, #1E2F1E 100%);
  color: #F4F8EC;
  font: inherit;
  font-size: 0.9375rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 14px 26px -14px rgba(30, 47, 30, 0.65);
  transition: box-shadow 0.15s ease, transform 0.15s ease, filter 0.15s ease;
}
.lg-submit:hover:not(:disabled) {
  filter: brightness(1.08);
  transform: translateY(-1px);
  box-shadow: 0 18px 30px -14px rgba(30, 47, 30, 0.7);
}
.lg-submit:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px rgba(95, 126, 69, 0.35), 0 14px 26px -14px rgba(30, 47, 30, 0.65);
}
.lg-submit:disabled { opacity: 0.65; cursor: not-allowed; transform: none; }
.lg-arrow { width: 1.05rem; height: 1.05rem; transition: transform 0.15s ease; }
.lg-submit:hover:not(:disabled) .lg-arrow { transform: translateX(2px); }

.lg-error {
  margin: 1rem 0 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.7rem;
  background: #FAE9E0;
  color: #6E2B22;
  font-size: 0.85rem;
  line-height: 1.4;
  text-align: center;
}

@media (max-width: 80rem) {
  .lg-wrap { padding: 2.5rem 3.5rem; column-gap: 3.5rem; }
}

@media (max-width: 64rem) {
  .lg-wrap { padding: 2.5rem 2.5rem; column-gap: 2.75rem; }
  .lg-lead { font-size: 1rem; }
}

@media (max-width: 52rem) {
  .lg-wrap {
    max-width: 34rem;
    padding: max(2.5rem, env(safe-area-inset-top)) 2rem max(2.5rem, env(safe-area-inset-bottom));
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    grid-template-areas:
      "brand"
      "hero"
      "side";
    align-content: center;
  }
  .lg-divider { display: none; }
  .lg-eyebrow { display: none; }
  .lg-brand { margin-bottom: 2rem; }
  .lg-hero { margin-bottom: 2.25rem; }
  .lg-title { font-size: 3.25rem; margin: 0.9rem 0 1.1rem; }
  .lg-side { max-width: none; }
}

@media (max-width: 30rem) {
  .lg-wrap {
    padding: max(1.75rem, env(safe-area-inset-top)) max(1.25rem, env(safe-area-inset-right)) max(1.75rem, env(safe-area-inset-bottom)) max(1.25rem, env(safe-area-inset-left));
    align-content: start;
  }
  .lg-brand { margin-bottom: 1.75rem; }
  .lg-title { font-size: 2.625rem; margin: 0 0 1rem; }
  .lg-rule { margin-bottom: 1rem; }
  .lg-lead { font-size: 0.9375rem; line-height: 1.55; }
  .lg-hero { margin-bottom: 1.75rem; }
  .lg-field input { font-size: 1rem; }
  .lg-submit { font-size: 1rem; }
}

@media (max-width: 30rem) and (max-height: 740px) {
  .lg :deep(.lb-branch) { display: none; }
}
</style>
