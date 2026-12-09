import api, { noteUserInput, idleForMs, sinceActivityReportedMs } from '../api';

const INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];
const DEFAULT_IDLE_MS = 30 * 60 * 1000;
const REPORT_EVERY_MS = 2 * 60 * 1000;
const TICK_MS = 15 * 1000;
const INPUT_THROTTLE_MS = 1000;

export function startSessionWatch({ onExpired }) {
  let idleLimitMs = DEFAULT_IDLE_MS;
  let nextCheckAt = 0;
  let checking = false;
  let lastInputEventAt = 0;
  let stopped = false;
  noteUserInput();

  const check = async () => {
    if (checking || stopped) return;
    checking = true;
    try {
      const { data } = await api.get('/auth/session');
      idleLimitMs = Number(data?.idleTimeoutMs) || idleLimitMs;
      nextCheckAt = Date.now() + Math.max(0, Number(data?.idleRemainingMs) || 0) + 1000;
    } catch (err) {
      if (!stopped && !err?.response && idleForMs() >= idleLimitMs) onExpired();
    } finally {
      checking = false;
    }
  };

  const onInput = () => {
    const now = Date.now();
    if (now - lastInputEventAt < INPUT_THROTTLE_MS) return;
    lastInputEventAt = now;
    noteUserInput();
    if (sinceActivityReportedMs() >= REPORT_EVERY_MS) check();
  };

  const tick = () => {
    if (idleForMs() >= idleLimitMs && Date.now() >= nextCheckAt) check();
  };

  const onVisible = () => {
    if (!document.hidden) tick();
  };

  const listen = { capture: true, passive: true };
  for (const name of INPUT_EVENTS) window.addEventListener(name, onInput, listen);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', tick);
  const timer = setInterval(tick, TICK_MS);

  return () => {
    stopped = true;
    clearInterval(timer);
    for (const name of INPUT_EVENTS) window.removeEventListener(name, onInput, listen);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', tick);
  };
}
