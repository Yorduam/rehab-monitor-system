<template>
  <div class="lb" :class="{ 'lb--paper': paper }" aria-hidden="true" :style="vars">
    <svg v-if="lines" class="lb-lines"viewBox="0 0 520 360" fill="none" preserveAspectRatio="xMaxYMin meet">
      <path d="M150 0 C 230 110, 360 150, 520 250" />
      <path d="M210 0 C 280 95, 390 130, 520 205" />
      <path d="M270 0 C 330 80, 420 110, 520 160" />
      <path d="M330 0 C 375 60, 445 88, 520 115" />
      <path d="M395 0 C 425 40, 470 60, 520 72" />
    </svg>
    <svg class="lb-branch" viewBox="0 0 330 500">
      <defs>
        <linearGradient id="lb-leaf-sheen" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#fff" stop-opacity="0.28" />
          <stop offset="0.55" stop-color="#fff" stop-opacity="0.06" />
          <stop offset="1" stop-color="#fff" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="lb-stem" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stop-color="#6E8A58" />
          <stop offset="1" stop-color="#A5BC8F" />
        </linearGradient>
        <filter id="lb-leaf-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.4" flood-color="#2F4A2F" flood-opacity="0.16" />
        </filter>
        <filter id="lb-leaf-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <g id="lb-leaf">
          <path d="M0 0 Q4 -0.4 9 0" fill="none" stroke="#7A9664" stroke-width="1.6" stroke-linecap="round" />
          <g transform="translate(8 0)">
          <path d="M0 0 C18 -16 58 -22 100 -6 Q56 -5 0 0Z" style="fill: var(--ld)" />
          <path d="M0 0 Q56 -5 100 -6 C64 6 24 11 0 0Z" style="fill: var(--ll)" />
          <path d="M0 0 C18 -16 58 -22 100 -6 C64 6 24 11 0 0Z" fill="url(#lb-leaf-sheen)" />
          <path d="M1 0 Q56 -5 99 -6" fill="none" stroke="#fff" stroke-opacity="0.38" stroke-width="1" />
          <path d="M20 -1.8 Q27 -6.8 33 -10.4 M20 -1.8 Q27 2.2 33 4.7 M36 -3.1 Q43 -8.1 49 -10.5 M36 -3.1 Q43 0.9 49 2.3 M52 -4.1 Q59 -9.1 65 -10.4 M52 -4.1 Q59 -0.1 65 0.2 M68 -5 Q75 -10 81 -10.1 M68 -5 Q75 -1 81 -1.8 M82 -5.5 Q89 -10.5 95 -9.7 M82 -5.5 Q89 -1.5 95 -3.4" fill="none" stroke="#fff" stroke-opacity="0.16" stroke-width="0.7" stroke-linecap="round" />
          </g>
        </g>
      </defs>
      <g class="lb-branch-back" filter="url(#lb-leaf-blur)" opacity="0.5">
        <path d="M-31.4 469.4 L-28.4 462.7 L-25.4 456 L-22.5 449.3 L-19.5 442.7 L-16.6 436.1 L-13.8 429.6 L-10.9 423.1 L-8 416.6 L-5.2 410.1 L-2.3 403.6 L0.5 397.2 L3.4 390.8 L6.3 384.4 L9.2 378 L12.1 371.7 L15 365.3 L18 359 L21 352.7 L24 346.4 L27.1 340.1 L30.2 333.8 L33.4 327.5 L36.6 321.2 L39.9 314.9 L43.3 308.7 L46.7 302.4 L50.1 296.1 L53.7 289.8 L57.3 283.5 L61 277.2 L64.8 270.9 L68.7 264.6 L72.7 258.3 L76.8 252 L81 245.7 L85.3 239.3 L89.7 232.9 L94.2 226.5 L98.8 220.1 L103.6 213.7 L104.4 214.3 L99.7 220.7 L95.1 227.2 L90.6 233.6 L86.3 240 L82 246.3 L77.9 252.7 L73.9 259 L69.9 265.4 L66.1 271.7 L62.3 278 L58.7 284.3 L55.1 290.6 L51.6 296.9 L48.2 303.2 L44.8 309.5 L41.5 315.8 L38.3 322 L35.1 328.3 L32 334.6 L28.9 340.9 L25.9 347.2 L22.9 353.6 L19.9 359.9 L17 366.2 L14.1 372.6 L11.3 379 L8.4 385.3 L5.6 391.8 L2.8 398.2 L0 404.6 L-2.8 411.1 L-5.7 417.6 L-8.5 424.1 L-11.3 430.7 L-14.1 437.2 L-17 443.8 L-19.8 450.5 L-22.7 457.2 L-25.7 463.9 L-28.6 470.6Z" fill="#A9BE95" />
        <use href="#lb-leaf" style="--ld:#9DB28A;--ll:#C9D7BB" transform="translate(4.5 391.3) rotate(-20) scale(1.04 -1.04)" />
<use href="#lb-leaf" style="--ld:#9DB28A;--ll:#C9D7BB" transform="translate(28 340.5) rotate(-108) scale(0.96 0.96)" />
<use href="#lb-leaf" style="--ld:#9DB28A;--ll:#C9D7BB" transform="translate(54.4 290.2) rotate(-20.4) scale(0.88 -0.88)" />
<use href="#lb-leaf" style="--ld:#9DB28A;--ll:#C9D7BB" transform="translate(82.4 244.7) rotate(-92.3) scale(0.78 0.78)" />
<use href="#lb-leaf" style="--ld:#9DB28A;--ll:#C9D7BB" transform="translate(104 214) rotate(-45.3) scale(0.62 -0.62)" />
      </g>
      <g class="lb-branch-front" filter="url(#lb-leaf-shadow)">
        <path d="M16 491.4 L18 484.4 L20.2 477.3 L22.6 470 L25 462.6 L27.6 455.1 L30.4 447.4 L33.3 439.6 L36.3 431.6 L39.5 423.6 L42.9 415.4 L46.4 407.1 L50.1 398.7 L54 390.2 L58 381.6 L62.2 372.9 L66.6 364 L71.2 355.1 L76 346.1 L80.9 337 L86.1 327.8 L91.5 318.6 L97 309.2 L102.8 299.8 L108.7 290.3 L114.9 280.8 L121.3 271.2 L127.9 261.5 L134.8 251.8 L141.9 242 L149.2 232.1 L156.7 222.2 L164.5 212.3 L172.5 202.3 L180.7 192.3 L189.2 182.3 L198 172.2 L207 162.1 L216.3 151.9 L225.8 141.8 L235.6 131.6 L236.4 132.4 L226.7 142.6 L217.2 152.8 L208 163 L199.1 173.1 L190.4 183.2 L181.9 193.3 L173.7 203.4 L165.8 213.4 L158.1 223.3 L150.7 233.2 L143.4 243.1 L136.4 252.9 L129.7 262.7 L123.1 272.4 L116.8 282 L110.7 291.6 L104.8 301.1 L99.1 310.5 L93.7 319.9 L88.4 329.2 L83.3 338.3 L78.5 347.4 L73.8 356.5 L69.3 365.4 L65 374.2 L60.8 382.9 L56.9 391.5 L53.1 400 L49.5 408.4 L46.1 416.7 L42.8 424.9 L39.7 432.9 L36.7 440.9 L33.9 448.7 L31.2 456.3 L28.7 463.9 L26.3 471.2 L24.1 478.5 L22 485.6 L20 492.6Z" fill="url(#lb-stem)" />
        <path d="M57.6 384.4 L61.1 384 L64.5 383.4 L68 382.8 L71.5 382.2 L75.1 381.4 L78.6 380.6 L82.2 379.8 L85.8 378.8 L89.4 377.8 L93 376.7 L96.7 375.5 L100.3 374.3 L104 373 L107.7 371.6 L111.4 370.1 L115.1 368.6 L118.9 367 L122.6 365.3 L126.4 363.5 L130.2 361.7 L134 359.7 L137.8 357.7 L141.6 355.7 L145.4 353.5 L149.2 351.2 L153.1 348.9 L156.9 346.5 L160.8 344 L164.6 341.4 L168.5 338.8 L172.4 336 L176.3 333.2 L180.2 330.3 L184.1 327.2 L188 324.2 L191.9 321 L195.8 317.7 L199.7 314.4 L203.6 310.9 L207.5 307.4 L208.1 308 L204.2 311.6 L200.3 315.1 L196.4 318.5 L192.6 321.8 L188.7 325 L184.8 328.2 L180.9 331.2 L177 334.2 L173.1 337 L169.3 339.8 L165.4 342.5 L161.6 345.2 L157.7 347.7 L153.9 350.2 L150 352.6 L146.2 354.8 L142.4 357.1 L138.5 359.2 L134.7 361.3 L130.9 363.2 L127.2 365.1 L123.4 367 L119.6 368.7 L115.9 370.4 L112.1 372 L108.4 373.5 L104.7 374.9 L101 376.3 L97.3 377.6 L93.7 378.8 L90 379.9 L86.4 381 L82.8 382 L79.2 382.9 L75.6 383.8 L72 384.5 L68.5 385.3 L65 385.9 L61.5 386.5 L58 387Z" fill="url(#lb-stem)" />
        <use href="#lb-leaf" style="--ld:#7E9A67;--ll:#A9C092" transform="translate(91.9 378.2) rotate(-63.2) scale(0.68 0.68)" />
<use href="#lb-leaf" style="--ld:#6A8752;--ll:#93AE7C" transform="translate(121.5 366.8) rotate(19.3) scale(0.64 -0.64)" />
<use href="#lb-leaf" style="--ld:#8FAA76;--ll:#BCCFA8" transform="translate(151.9 350.5) rotate(-73.6) scale(0.58 0.58)" />
<use href="#lb-leaf" style="--ld:#7E9A67;--ll:#A9C092" transform="translate(179.8 331.3) rotate(0.6) scale(0.52 -0.52)" />
<use href="#lb-leaf" style="--ld:#8FAA76;--ll:#BCCFA8" transform="translate(207.8 307.7) rotate(-34.7) scale(0.46 -0.46)" />
        <use href="#lb-leaf" style="--ld:#56733F;--ll:#7B9864" transform="translate(33.2 444.9) rotate(-22) scale(0.96 -0.96)" />
<use href="#lb-leaf" style="--ld:#6A8752;--ll:#93AE7C" transform="translate(47.2 409.4) rotate(-109) scale(0.92 0.92)" />
<use href="#lb-leaf" style="--ld:#7E9A67;--ll:#A9C092" transform="translate(77.2 346.8) rotate(-108) scale(0.86 0.86)" />
<use href="#lb-leaf" style="--ld:#56733F;--ll:#7B9864" transform="translate(98.1 309.9) rotate(-17.1) scale(0.84 -0.84)" />
<use href="#lb-leaf" style="--ld:#6A8752;--ll:#93AE7C" transform="translate(122.2 271.8) rotate(-94.2) scale(0.76 0.76)" />
<use href="#lb-leaf" style="--ld:#7E9A67;--ll:#A9C092" transform="translate(147 236.6) rotate(-11.5) scale(0.72 -0.72)" />
<use href="#lb-leaf" style="--ld:#8FAA76;--ll:#BCCFA8" transform="translate(174.7 200.8) rotate(-88.9) scale(0.64 0.64)" />
<use href="#lb-leaf" style="--ld:#8FAA76;--ll:#BCCFA8" transform="translate(202.1 168.6) rotate(-14.5) scale(0.56 -0.56)" />
<use href="#lb-leaf" style="--ld:#8FAA76;--ll:#BCCFA8" transform="translate(236 132) rotate(-39.9) scale(0.48 -0.48)" />
      </g>
    </svg>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  z: { type: Number, default: -1 },
  branchLeft: { type: String, default: '-1rem' },
  branchSize: { type: String, default: 'clamp(17rem, 20vw, 26rem)' },
  linesTop: { type: String, default: '0px' },
  glow: { type: String, default: '58% 42%' },
  lines: { type: Boolean, default: true },
  paper: { type: Boolean, default: false },
  mobileBranchLeft: { type: String, default: '-1rem' }
})

const vars = computed(() => ({
  zIndex: props.z,
  '--lb-branch-left': props.branchLeft,
  '--lb-branch-size': props.branchSize,
  '--lb-lines-top': props.linesTop,
  '--lb-glow': props.glow,
  '--lb-branch-left-m': props.mobileBranchLeft
}))
</script>

<style scoped>
.lb {
  position: fixed; inset: 0; pointer-events: none; overflow: hidden;
  background:
    radial-gradient(60% 55% at var(--lb-glow), #FFFFFF 0%, rgba(255, 255, 255, 0.85) 40%, rgba(255, 255, 255, 0) 100%),
    radial-gradient(45% 45% at 12% 100%, rgba(224, 235, 209, 0.55) 0%, rgba(238, 244, 226, 0) 70%),
    linear-gradient(180deg, #FAFAF6 0%, #F4F3EE 100%);
}
.lb--paper {
  background:
    radial-gradient(70% 60% at var(--lb-glow), rgba(255, 255, 255, 0.75) 0%, rgba(255, 255, 255, 0) 70%),
    #F7F4ED;
}
.lb-lines {
  position: absolute; top: var(--lb-lines-top); right: 0;
  width: min(34rem, 45vw); height: auto;
  stroke: #C9CEC1; stroke-width: 1; opacity: 0.7;
}
.lb-branch {
  position: absolute; bottom: -1rem; left: var(--lb-branch-left);
  width: var(--lb-branch-size); height: auto;
  opacity: 0.95;
  transform-origin: 0 100%;
  animation: lbSway 9s ease-in-out infinite;
}
@keyframes lbSway { 0%, 100% { rotate: 0deg; } 50% { rotate: 1.2deg; } }

@media (prefers-reduced-motion: reduce) {
  .lb-branch { animation: none; }
}

@media (max-width: 48rem) {
  .lb-lines { width: 70vw; }
  .lb-branch { left: var(--lb-branch-left-m); width: 12rem; opacity: 0.85; }
}
</style>
