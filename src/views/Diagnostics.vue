<template>
  <div class="dg" :class="{ 'dg--readonly': readonlyAll }">
    <section v-if="!recipient" class="dg-gate">
      <Teleport to="body">
        <LeafBackdrop branch-left="calc(var(--sidebar-width, 260px) - 0.75rem)" lines-top="3.5rem" />
      </Teleport>

      <div class="dg-gate-card">
        <svg class="dg-gate-watermark" viewBox="0 0 200 200" fill="none" aria-hidden="true">
          <path d="M20 190 C 40 120, 90 60, 180 20" />
          <path d="M70 120 C 60 90, 70 60, 100 40 C 110 70, 100 100, 70 120Z" />
          <path d="M110 80 C 120 55, 145 40, 175 40 C 160 65, 140 80, 110 80Z" />
          <path d="M45 160 C 30 135, 32 110, 50 90 C 62 115, 60 140, 45 160Z" />
        </svg>
        <div class="dg-gate-iconwrap" aria-hidden="true">
          <span class="dg-gate-dot dg-gate-dot--a"></span>
          <span class="dg-gate-dot dg-gate-dot--b"></span>
          <span class="dg-gate-dot dg-gate-dot--c"></span>
          <div class="dg-gate-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          </div>
        </div>
        <div class="dg-gate-body">
          <h2 class="dg-gate-title">{{ gateTitle }}</h2>
          <p class="dg-gate-text">{{ gateText }}</p>
          <div v-if="gateHasButton" class="dg-gate-actions">
            <button type="button" class="dg-btn dg-btn--primary dg-btn--lg" @click="openPicker">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
              Выбрать реабилитанта
            </button>
            <span class="dg-gate-divider" aria-hidden="true"></span>
            <button type="button" class="dg-gate-search-link" @click="openPicker">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
              Поиск по ФИО, диагнозу или группе
            </button>
          </div>
        </div>
      </div>
    </section>

    <template v-else>
      <section class="dg-hero" aria-labelledby="dg-hero-name">
        <div class="dg-avatar" aria-hidden="true">{{ recipient.initials }}</div>
        <div class="dg-identity">
          <div class="dg-eyebrow">{{ heroEyebrow }}</div>
          <div class="dg-name-row">
            <h1 id="dg-hero-name" class="dg-name">{{ recipient.fullName }}</h1>
            <button type="button" class="dg-switch" @click="openPicker">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
              Сменить
            </button>
          </div>
          <div class="dg-meta">
            <span>{{ recipient.code }}</span>
            <span>{{ recipientAgeLine }}</span>
            <span>{{ recipient.diagnosis }}</span>
            <span v-if="session?.ageGroupLabel">МКФ: {{ session.ageGroupLabel }}</span>
          </div>
        </div>
        <div class="dg-hero-side">
          <div class="dg-progress" v-if="session">
            <div class="dg-progress-label">{{ heroProgress.label }}</div>
            <div class="dg-progress-value">{{ heroProgress.done }}<span> / {{ heroProgress.total }}</span></div>
            <div class="dg-progress-track" aria-hidden="true"><div class="dg-progress-fill" :style="{ width: heroProgress.pct + '%' }"></div></div>
          </div>
          <button
            v-if="session?.canDownloadProtocol"
            type="button"
            class="dg-btn dg-btn--ghost dg-protocol"
            :disabled="protocolBusy"
            @click="downloadProtocol"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
            {{ protocolBusy ? 'Формируем…' : 'Протокол МКФ (Word)' }}
          </button>
        </div>
      </section>

      <section class="dg-history" aria-label="Диагностики реабилитанта">
        <header class="dg-history-head">
          <h2 class="dg-h2">История диагностик</h2>
          <span class="dg-count">{{ sessionTabs.length }}</span>
        </header>
        <div class="dg-history-row">
          <div class="dg-tabs" role="tablist" aria-label="Переключение по диагностикам">
            <button
              v-for="tab in sessionTabs"
              :key="tab.id"
              type="button"
              role="tab"
              class="dg-tab"
              :class="{ 'is-active': tab.id === selectedSessionId, 'is-done': tab.done, 'is-live': tab.live }"
              :aria-selected="tab.id === selectedSessionId"
              @click="selectSession(tab.id)"
            >
              <span class="dg-tab-num">{{ tab.num }}</span>
              <span class="dg-tab-body">
                <span class="dg-tab-kind">{{ tab.kindLabel }}<template v-if="tab.ordinal"> · {{ tab.ordinal }}</template></span>
                <span class="dg-tab-meta">{{ tab.dateLabel }} · {{ tab.stateLabel }}<template v-if="tab.progress && !tab.done"> · {{ tab.progress }}</template></span>
              </span>
            </button>
            <p v-if="!sessionsLoading && !sessionTabs.length" class="dg-empty-inline">Диагностик пока не было</p>
            <p v-if="sessionsLoading && !sessionTabs.length" class="dg-empty-inline">Загружаем…</p>
          </div>
          <div v-if="isTeacher" class="dg-history-actions">
            <button v-if="canJoinSelected" type="button" class="dg-btn dg-btn--secondary" :disabled="sessionBusy" @click="joinSelectedSession">Присоединиться</button>
            <div class="dg-start">
              <label class="sr-only" for="dg-start-kind">Тип новой диагностики</label>
              <select id="dg-start-kind" v-model="startKind" class="dg-select" :disabled="sessionBusy">
                <option value="interim">Промежуточная</option>
                <option value="final">Повторная (контрольная)</option>
              </select>
              <button type="button" class="dg-btn dg-btn--primary" :disabled="sessionBusy" @click="startObservation">Начать</button>
            </div>
          </div>
        </div>
        <p v-if="switchNote" class="dg-note" role="status">{{ switchNote }}</p>
        <p v-if="loadError" class="dg-note dg-note--error" role="alert">{{ loadError }}</p>
      </section>

      <section v-if="!session && !sessionsLoading" class="dg-blank">
        <h2 class="dg-h2">У реабилитанта нет диагностик</h2>
        <p>Первичную диагностику назначает сотрудник в разделе «Расписание». Промежуточную и повторную (контрольную) начинает преподаватель, когда первичная завершена заключением.</p>
      </section>

      <template v-if="session">
        <p v-if="session.status === 'cancelled'" class="dg-banner dg-banner--muted">Эта диагностика отменена — бланки доступны только для просмотра.</p>
        <p v-else-if="historyMode" class="dg-banner dg-banner--muted">Диагностика закрыта заключением — бланки зафиксированы и доступны только для просмотра.</p>
        <p v-else-if="isEmployee" class="dg-banner dg-banner--muted">Режим просмотра: сотрудник видит бланки, но не заполняет их.</p>
        <p v-if="kind !== 'primary' && !session.hasBaseline" class="dg-banner dg-banner--warn">
          Первичная диагностика проведена в прежнем формате (не по МКФ) — сравнить баллы и посчитать эффективность курса не с чем.
        </p>

        <nav class="dg-route" aria-label="Маршрут диагностики">
          <button
            v-for="st in routeTiles"
            :key="st.key"
            type="button"
            class="dg-tile"
            :class="['is-' + st.state, { 'is-mine': st.mine }]"
            @click="goToStage(st.key)"
          >
            <span class="dg-tile-num">{{ st.num }}</span>
            <span class="dg-tile-name">{{ st.title }}</span>
            <span class="dg-tile-state">{{ st.stateLabel }}</span>
          </button>
        </nav>

        <article
          v-for="st in STAGES"
          :id="'dg-stage-' + st.key"
          :key="st.key"
          class="dg-stage"
          :class="['tone-' + st.tone, 'is-' + stageState(st), { 'is-collapsed': collapsed[st.key] }]"
        >
          <button type="button" class="dg-stage-head" :aria-expanded="!collapsed[st.key]" @click="toggleStage(st.key)">
            <span class="dg-stage-num">{{ st.num }}</span>
            <span class="dg-stage-info">
              <span class="dg-stage-title">{{ st.title }}</span>
              <span class="dg-stage-sub">{{ stageSubtitle(st) }}</span>
            </span>
            <span class="dg-badge" :class="'is-' + stageState(st)">{{ stageBadge(st) }}</span>
            <svg class="dg-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
          </button>

          <div v-show="!collapsed[st.key]" class="dg-stage-body">
            <p v-if="!stageTabs(st).length" class="dg-muted">
              {{ kind === 'primary' ? 'Специалисты этого этапа ещё не подключены.' : 'В этой диагностике по этому этапу никто не участвует.' }}
            </p>
            <template v-else>
              <div v-if="stageTabs(st).length > 1" class="dg-subtabs" role="tablist" :aria-label="'Направления этапа ' + st.title">
                <button
                  v-for="p in stageTabs(st)"
                  :key="p"
                  type="button"
                  role="tab"
                  class="dg-subtab"
                  :class="{ 'is-active': activeProfile(st) === p }"
                  :aria-selected="activeProfile(st) === p"
                  @click="activeTab[st.key] = p"
                >
                  <span class="dg-subtab-dot" :class="'is-' + profileState(p)" aria-hidden="true"></span>
                  {{ PROFILE_LABELS[p] }}
                </button>
              </div>

              <div v-for="p in [activeProfile(st)]" :key="p" class="dg-panel" role="tabpanel">
                <div class="dg-panel-head">
                  <h3 class="dg-panel-title">{{ PROFILE_TITLES[p] }}</h3>
                  <span v-if="kind !== 'primary' && session.baseline?.profiles?.[p]" class="dg-panel-sub">
                    Сравнение с первичной от {{ ruDate(session.baseline.date) }}
                  </span>
                </div>

                <div v-if="canDelegate" class="dg-delegate">
                  <div class="dg-delegate-title">Кто заполняет этот блок</div>
                  <div v-for="b in blocksOf(p)" :key="b.id" class="dg-delegate-row">
                    <template v-if="deleg.editId === b.id">
                      <select v-model="deleg.editPick" class="dg-select" :aria-label="'Новый преподаватель для блока ' + PROFILE_LABELS[p]">
                        <option value="">— выберите преподавателя —</option>
                        <option v-for="t in delegateOptions[p]" :key="t.id" :value="t.id">{{ specialistShort(t) }}</option>
                      </select>
                      <button type="button" class="dg-btn dg-btn--primary dg-btn--sm" :disabled="!deleg.editPick || deleg.busy === p" @click="saveBlockOwner(p, b.id)">Сохранить</button>
                      <button type="button" class="dg-btn dg-btn--secondary dg-btn--sm" :disabled="deleg.busy === p" @click="deleg.editId = 0">Отмена</button>
                    </template>
                    <template v-else-if="deleg.removeId === b.id">
                      <span class="dg-delegate-name">Убрать блок <b>{{ b.specialistName }}</b>? Всё заполненное в бланке пропадёт.</span>
                      <button type="button" class="dg-btn dg-btn--danger dg-btn--sm" :disabled="deleg.busy === p" @click="removeBlock(p, b.id)">Да, убрать</button>
                      <button type="button" class="dg-btn dg-btn--secondary dg-btn--sm" :disabled="deleg.busy === p" @click="deleg.removeId = 0">Отмена</button>
                    </template>
                    <template v-else>
                      <span class="dg-delegate-name">Запись идёт за: <b>{{ b.specialistName || 'преподаватель' }}</b></span>
                      <button v-if="delegateOptions[p].length && b.blockStatus !== 'completed'" type="button" class="dg-link" @click="startOwnerEdit(b.id)">Изменить</button>
                      <button v-if="b.blockStatus !== 'completed'" type="button" class="dg-link dg-link--danger" @click="askRemove(b.id)">Убрать</button>
                    </template>
                  </div>
                  <div v-if="!blocksOf(p).length" class="dg-delegate-row">
                    <template v-if="delegateOptions[p].length">
                      <select v-model="deleg.pick[p]" class="dg-select" :aria-label="'Преподаватель, за которого заполняется блок ' + PROFILE_LABELS[p]">
                        <option value="">— выберите преподавателя —</option>
                        <option v-for="t in delegateOptions[p]" :key="t.id" :value="t.id">{{ specialistShort(t) }}</option>
                      </select>
                      <button type="button" class="dg-btn dg-btn--secondary dg-btn--sm" :disabled="!deleg.pick[p] || deleg.busy === p" @click="openBlockFor(p)">Открыть блок</button>
                    </template>
                    <span v-else class="dg-muted">Свободных преподавателей этой ориентированности нет.</span>
                  </div>
                  <p v-if="deleg.notes[p]" class="dg-note">{{ deleg.notes[p] }}</p>
                </div>

                <p v-if="!blocksOf(p).length && !canDelegate" class="dg-muted">Специалист этого направления ещё не подключён.</p>

                <div v-for="b in blocksOf(p)" :key="b.id" class="dg-block" :class="{ 'is-mine': b.isMine }">
                  <div class="dg-block-head">
                    <span class="dg-block-av" aria-hidden="true">{{ initialsOf(b.specialistName) }}</span>
                    <span class="dg-block-who">
                      <b>{{ b.specialistName || 'Специалист' }}<template v-if="b.isMine"> · вы</template></b>
                      <span>{{ blockMeta(b) }}</span>
                    </span>
                    <span class="dg-pill" :class="b.blockStatus === 'completed' ? 'is-done' : 'is-progress'">
                      {{ b.blockStatus === 'completed' ? 'Сдан' : 'В работе' }}
                    </span>
                  </div>

                  <p v-if="b.resultsHidden" class="dg-muted dg-block-hidden">
                    Результаты блока видят автор, сотрудники и преподаватели с правом просмотра всех результатов.
                  </p>
                  <div v-else-if="drafts[b.id]?.legacy" class="dg-legacy">
                    <p><b>Бланк заполнен в прежнем формате (до перехода на МКФ).</b> Его результаты сохранены и видны в карточке реабилитанта, но в протокол МКФ и расчёт эффективности не попадают.</p>
                    <button v-if="canEditRaw(b)" type="button" class="dg-btn dg-btn--secondary dg-btn--sm" @click="restartAsMkf(b)">Заполнить заново по МКФ</button>
                  </div>
                  <MkfSheet
                    v-else-if="drafts[b.id]"
                    :profile-key="b.profileKey"
                    :age-group="sheetAgeGroup(b)"
                    :kind="kind"
                    :baseline="baselineFor(b.profileKey)"
                    :readonly="!canEdit(b)"
                    :model-value="drafts[b.id].value"
                    @update:model-value="onSheetChange(b, $event)"
                  />

                  <ul v-if="drafts[b.id]?.errors?.length" class="dg-errors" role="alert">
                    <li v-for="(e, i) in drafts[b.id].errors" :key="i">{{ e }}</li>
                  </ul>

                  <div v-if="canEdit(b) || canReopen(b)" class="dg-block-actions">
                    <span class="dg-save-state" :class="{ 'is-dirty': drafts[b.id]?.dirty }">{{ saveStateText(b) }}</span>
                    <span class="dg-spacer"></span>
                    <template v-if="canEdit(b)">
                      <button type="button" class="dg-btn dg-btn--secondary" :disabled="!!drafts[b.id]?.busy" @click="saveDraft(b)">
                        {{ drafts[b.id]?.busy === 'save' ? 'Сохраняем…' : 'Сохранить' }}
                      </button>
                      <button type="button" class="dg-btn dg-btn--primary" :disabled="!!drafts[b.id]?.busy" @click="completeBlock(b)">
                        {{ drafts[b.id]?.busy === 'complete' ? 'Сдаём…' : 'Сдать этап' }}
                      </button>
                    </template>
                    <button v-else type="button" class="dg-btn dg-btn--secondary" :disabled="!!drafts[b.id]?.busy" @click="reopenBlock(b)">Вернуть в работу</button>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </article>

        <article id="dg-stage-final" class="dg-stage tone-teal" :class="['is-' + finalState, { 'is-collapsed': collapsed.final }]">
          <button type="button" class="dg-stage-head" :aria-expanded="!collapsed.final" @click="toggleStage('final')">
            <span class="dg-stage-num">04</span>
            <span class="dg-stage-info">
              <span class="dg-stage-title">{{ kind === 'final' ? 'Заключение и эффективность курса' : 'Заключение' }}</span>
              <span class="dg-stage-sub">{{ finalSubtitle }}</span>
            </span>
            <span class="dg-badge" :class="'is-' + finalState">{{ finalBadge }}</span>
            <svg class="dg-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
          </button>

          <div v-show="!collapsed.final" class="dg-stage-body">
            <div v-if="session.blocks.length" class="dg-authors">
              <div class="dg-authors-label">Бланки</div>
              <ul>
                <li v-for="b in session.blocks" :key="b.id" :class="{ 'is-done': b.blockStatus === 'completed' }">
                  <span class="dg-authors-dot" aria-hidden="true"></span>
                  {{ PROFILE_LABELS[b.profileKey] || 'Направление' }} — {{ b.specialistName || 'специалист' }}
                  <small>{{ b.blockStatus === 'completed' ? 'сдан' : 'в работе' }}</small>
                </li>
              </ul>
            </div>

            <div v-if="session.conclusion && !concl.editing" class="dg-concl">
              <div v-if="kind === 'primary' && session.conclusion.verdict" class="dg-verdict-pill" :class="'is-' + session.conclusion.verdict">
                {{ verdictTitle(session.conclusion.verdict) }}
              </div>
              <MkfEvaluation
                v-if="kind === 'final' && session.conclusion.evaluation"
                class="dg-concl-eval"
                :evaluation="session.conclusion.evaluation"
                readonly
              />
              <p v-else-if="kind === 'final'" class="dg-muted">Заключение выдано до перехода на МКФ — оценки эффективности нет.</p>
              <h4 class="dg-h4">Заключение</h4>
              <p class="dg-concl-text">{{ session.conclusion.summary }}</p>
              <template v-if="session.conclusion.recommendations">
                <h4 class="dg-h4">Рекомендации</h4>
                <p class="dg-concl-text">{{ session.conclusion.recommendations }}</p>
              </template>
              <div class="dg-concl-foot">
                <span class="dg-muted">Выдал(а): {{ session.conclusion.authorName || 'специалист' }}<template v-if="session.conclusion.issuedAt">, {{ ruDateTime(session.conclusion.issuedAt) }}</template></span>
                <span class="dg-spacer"></span>
                <button v-if="canWriteConclusion" type="button" class="dg-btn dg-btn--secondary dg-btn--sm" @click="editConclusion">Изменить заключение</button>
              </div>
            </div>

            <p v-else-if="!canWriteConclusion" class="dg-muted">
              {{ isEmployee ? 'Заключение пока не выдано.' : 'Заключение выдаёт специалист с правом выдачи заключений. Пока оно не выдано.' }}
            </p>

            <form v-else class="dg-concl-form" @submit.prevent="submitConclusion(false)">
              <div v-if="conclusionGate" class="dg-banner dg-banner--lock" role="status">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" aria-hidden="true"><rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></svg>
                <span>{{ conclusionGate }}</span>
              </div>

              <fieldset v-if="kind === 'primary'" class="dg-fieldset">
                <legend class="dg-legend">Решение по итогам диагностики</legend>
                <div class="dg-verdicts" role="radiogroup">
                  <button
                    v-for="v in VERDICTS"
                    :key="v.key"
                    type="button"
                    role="radio"
                    class="dg-verdict"
                    :class="['tone-' + v.tone, { 'is-on': concl.verdict === v.key }]"
                    :aria-checked="concl.verdict === v.key"
                    @click="concl.verdict = v.key"
                  >
                    <span class="dg-verdict-title">{{ v.title }}</span>
                    <span class="dg-verdict-sub">{{ v.sub }}</span>
                  </button>
                </div>
              </fieldset>

              <fieldset v-if="kind === 'final'" class="dg-fieldset">
                <legend class="dg-legend">Оценка эффективности курса</legend>
                <p v-if="evalLoading" class="dg-muted">Считаем показатели…</p>
                <p v-else-if="evalError" class="dg-note dg-note--error">{{ evalError }}</p>
                <template v-else-if="evalPreview">
                  <p v-if="evalPreview.missingProfiles?.length" class="dg-banner dg-banner--warn">
                    Нет сданных повторных бланков по направлениям: {{ evalPreview.missingProfiles.map((x) => x.label).join(', ') }}. Пока R и C посчитаны без них.
                  </p>
                  <MkfEvaluation v-model="concl.evaluation" :preview="evalPreview" />
                </template>
              </fieldset>

              <label class="dg-legend" for="dg-concl-summary">{{ kind === 'primary' ? 'Комментарий и обоснование' : 'Заключение' }}</label>
              <textarea
                id="dg-concl-summary"
                v-model="concl.summary"
                class="dg-textarea"
                rows="4"
                maxlength="8000"
                :placeholder="kind === 'primary' ? 'Особые условия, формат занятий, ограничения' : 'Итоги диагностики, динамика, выводы'"
              ></textarea>
              <label class="dg-legend" for="dg-concl-recs">Рекомендации</label>
              <textarea
                id="dg-concl-recs"
                v-model="concl.recommendations"
                class="dg-textarea"
                rows="3"
                maxlength="8000"
                placeholder="Рекомендации для куратора программы и семьи"
              ></textarea>

              <p v-if="concl.error" class="dg-note dg-note--error" role="alert">{{ concl.error }}</p>
              <div v-if="concl.confirm" class="dg-banner dg-banner--warn">
                <span>{{ concl.confirm }}</span>
                <button type="button" class="dg-btn dg-btn--danger dg-btn--sm" :disabled="concl.busy" @click="submitConclusion(true)">Выдать всё равно</button>
              </div>

              <div class="dg-concl-actions">
                <button v-if="session.conclusion" type="button" class="dg-btn dg-btn--secondary" :disabled="concl.busy" @click="cancelConclusionEdit">Отмена</button>
                <span class="dg-spacer"></span>
                <button type="submit" class="dg-btn dg-btn--primary" :disabled="concl.busy || (!!conclusionGate && !isAdmin)">
                  {{ concl.busy ? 'Сохраняем…' : (session.conclusion ? 'Сохранить заключение' : 'Выдать заключение') }}
                </button>
              </div>
            </form>
          </div>
        </article>
      </template>
    </template>

    <div v-if="pickerOpen" class="dg-modal-backdrop" @click.self="closePicker">
      <div class="dg-modal" role="dialog" aria-modal="true" aria-labelledby="dg-picker-title">
        <header class="dg-modal-head">
          <h2 id="dg-picker-title" class="dg-h2">Выбрать реабилитанта</h2>
          <button type="button" class="dg-modal-close" aria-label="Закрыть" @click="closePicker">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </header>
        <div class="dg-modal-search">
          <label class="sr-only" for="dg-picker-search">Поиск реабилитанта</label>
          <input id="dg-picker-search" ref="pickerInput" v-model="pickerQuery" type="text" placeholder="Поиск по ФИО, диагнозу или группе…" autocomplete="off" />
        </div>
        <div class="dg-modal-list" role="listbox" aria-label="Реабилитанты">
          <p v-if="recipientsLoading" class="dg-muted dg-modal-empty">Загружаем список…</p>
          <p v-else-if="!filteredRecipients.length" class="dg-muted dg-modal-empty">Реабилитанты не найдены</p>
          <button
            v-for="r in filteredRecipients"
            :key="r.id"
            type="button"
            role="option"
            class="dg-person"
            :class="{ 'is-selected': recipient?.id === r.id }"
            :aria-selected="recipient?.id === r.id"
            @click="chooseRecipient(r)"
          >
            <span class="dg-person-av" aria-hidden="true">{{ r.initials }}</span>
            <span class="dg-person-body">
              <span class="dg-person-name">{{ r.fullName }}</span>
              <span class="dg-person-meta">{{ [r.code, ageLine(r), r.diagnosis, r.groupName].filter(Boolean).join(' · ') }}</span>
            </span>
          </button>
        </div>
      </div>
    </div>

    <div class="dg-toast" :class="{ 'is-shown': toast.shown, 'is-error': toast.error }" role="status" aria-live="polite">{{ toast.text }}</div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import api from '../api'
import { useAuthStore } from '../stores/auth'
import { usePageStore } from '../stores/page'
import { formatDiagnoses } from '../utils/diagnosisList'
import { recipientAge } from '../utils/recipient'
import MkfSheet from '../components/MkfSheet.vue'
import MkfEvaluation from '../components/MkfEvaluation.vue'
import LeafBackdrop from '../components/LeafBackdrop.vue'
import {
  KIND_LABELS, KIND_TITLES, PROFILE_LABELS, PROFILE_TITLES,
  isMkfResults, emptyMkfResults, completionErrors
} from '../utils/mkf'

const auth = useAuthStore()
const pageStore = usePageStore()

const STAGES = [
  { key: 'psy', num: '01', title: 'Психолог + логопед', profiles: ['psy', 'log'], tone: 'blue' },
  { key: 'afk', num: '02', title: 'АФК', profiles: ['afk'], tone: 'amber' },
  { key: 'soc', num: '03', title: 'Творческая диагностика', profiles: ['vocal', 'theatre', 'instrument', 'izo'], tone: 'plum' }
]
const ALL_PROFILES = STAGES.flatMap((s) => s.profiles)
const STATUS_LABELS = { open: 'ожидает', in_progress: 'идёт', completed: 'завершена', cancelled: 'отменена' }
const VERDICTS = [
  { key: 'recommended', title: 'Рекомендованы', sub: 'Зачислить на программу реабилитации', tone: 'yes' },
  { key: 'trial', title: 'Пробные (2 недели)', sub: 'Решение по итогам пробного периода', tone: 'wait' },
  { key: 'rejected', title: 'Не рекомендованы', sub: 'С обоснованием ниже', tone: 'no' }
]
const POLL_MS = 15000

const isTeacher = computed(() => auth.isTeacher)
const isEmployee = computed(() => auth.isEmployee)
const isAdmin = computed(() => auth.isAdmin)
const sharedAccess = computed(() => isTeacher.value && auth.user?.canFillForOthers === true)
const teacherProfileKey = ref('')

const recipients = ref([])
const recipientsLoading = ref(false)
const recipient = ref(null)
const pickerOpen = ref(false)
const pickerQuery = ref('')
const pickerInput = ref(null)

const sessions = ref([])
const sessionsLoading = ref(false)
const loadError = ref('')
const selectedSessionId = ref(null)
const sessionBusy = ref(false)
const startKind = ref('interim')
const switchNote = ref('')
const protocolBusy = ref(false)

const drafts = reactive({})
const activeTab = reactive({})
const collapsed = reactive({ psy: false, afk: false, soc: false, final: false })

const specialists = ref([])
const deleg = reactive({ pick: {}, notes: {}, busy: '', editId: 0, editPick: '', removeId: 0 })

const concl = reactive({
  verdict: '',
  summary: '',
  recommendations: '',
  evaluation: {},
  editing: false,
  busy: false,
  error: '',
  confirm: ''
})
const evalPreview = ref(null)
const evalLoading = ref(false)
const evalError = ref('')

const toast = reactive({ text: '', shown: false, error: false })
let toastTimer = null
let pollTimer = null
let loadSeq = 0

const ruDate = (value) => {
  const m = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}.${m[2]}.${m[1]}` : ''
}
const ruDateTime = (value) => {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
const clone = (v) => JSON.parse(JSON.stringify(v))
const initialsOf = (name) => String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '—'
const specialistShort = (t) => [t.lastName, t.firstName].filter(Boolean).join(' ').trim() || t.email || `#${t.id}`
const verdictTitle = (key) => VERDICTS.find((v) => v.key === key)?.title || key

function declAge(n) {
  if (!Number.isInteger(n) || n < 0) return ''
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return `${n} год`
  if ([2, 3, 4].includes(m10) && ![12, 13, 14].includes(m100)) return `${n} года`
  return `${n} лет`
}

function normalizeRecipient(raw) {
  const fullName = [raw.lastName, raw.firstName, raw.middleName].filter(Boolean).join(' ').trim() || raw.fullName || 'Реабилитант'
  const birth = raw.birthDate ? new Date(raw.birthDate) : null
  return {
    id: raw.id,
    fullName,
    initials: initialsOf(fullName),
    birthDate: raw.birthDate || null,
    age: recipientAge(raw),
    birthLabel: birth && !Number.isNaN(birth.getTime()) ? birth.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' }) : '',
    diagnosis: formatDiagnoses(raw.diagnosis) || 'Нозология не указана',
    groupName: raw.groupName || raw.group?.groupName || raw.group?.name || '',
    code: raw.code || 'R-' + String(raw.id).padStart(6, '0')
  }
}

const ageLine = (r) => {
  const a = declAge(r.age)
  return a && r.birthLabel ? `${a} · ${r.birthLabel}` : a || r.birthLabel || 'возраст не указан'
}
const recipientAgeLine = computed(() => (recipient.value ? ageLine(recipient.value) : ''))

const teacherHasList = ref(false)
const gateHasButton = computed(() => (isTeacher.value ? teacherHasList.value : true))
const gateTitle = computed(() => (isTeacher.value && !teacherHasList.value && !recipientsLoading.value ? 'Нет отмеченных реабилитантов' : 'Выберите реабилитанта'))
const gateText = computed(() => {
  if (isTeacher.value) {
    return teacherHasList.value || recipientsLoading.value
      ? 'Выберите реабилитанта, чтобы открыть бланк МКФ или начать промежуточную либо повторную диагностику.'
      : 'Отметьте «Присутствует» на вкладке «Реабилитанты» — и направленный на диагностику реабилитант появится здесь.'
  }
  return 'Чтобы открыть диагностику, сначала выберите реабилитанта из списка.'
})

const filteredRecipients = computed(() => {
  const q = pickerQuery.value.trim().toLowerCase()
  if (!q) return recipients.value
  return recipients.value.filter((r) => [r.fullName, r.diagnosis, r.groupName, r.code].join(' ').toLowerCase().includes(q))
})

const session = computed(() => sessions.value.find((s) => s.id === selectedSessionId.value) || null)
const kind = computed(() => session.value?.kind || 'primary')
const historyMode = computed(() => ['completed', 'cancelled'].includes(session.value?.status))
const readonlyAll = computed(() => isEmployee.value || historyMode.value)
const canDelegate = computed(() => sharedAccess.value && !readonlyAll.value && !!session.value)
const canWriteConclusion = computed(() => !!session.value?.canConclude && !isEmployee.value && session.value?.status !== 'cancelled')

const sessionTabs = computed(() =>
  sessions.value
    .filter((s) => s.status !== 'cancelled' || s.id === selectedSessionId.value)
    .slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.id) - Number(b.id))
    .map((s, i, all) => {
      const k = s.kind || 'primary'
      const same = all.filter((x) => (x.kind || 'primary') === k)
      return {
        id: s.id,
        num: String(i + 1).padStart(2, '0'),
        kindLabel: KIND_LABELS[k] || KIND_LABELS.primary,
        ordinal: same.length > 1 ? same.findIndex((x) => x.id === s.id) + 1 : 0,
        dateLabel: ruDate(s.date),
        stateLabel: STATUS_LABELS[s.status] || s.status,
        progress: s.total ? `${s.completed || 0} из ${s.total}` : '',
        done: s.status === 'completed',
        live: s.status === 'in_progress'
      }
    })
)

const heroEyebrow = computed(() => {
  const s = session.value
  if (!s) return 'Диагностика по МКФ'
  return [KIND_TITLES[s.kind] || KIND_TITLES.primary, ruDate(s.date), readonlyAll.value ? 'только просмотр' : ''].filter(Boolean).join(' · ')
})

const heroProgress = computed(() => {
  const s = session.value
  if (!s) return { label: '', done: 0, total: 0, pct: 0 }
  const total = s.blocks.length
  const done = s.blocks.filter((b) => b.blockStatus === 'completed').length + (s.conclusion ? 1 : 0)
  const all = total + 1
  return { label: 'Бланков и заключение', done, total: all, pct: Math.round((done / all) * 100) }
})

const canJoinSelected = computed(() => {
  const s = session.value
  if (!isTeacher.value || !s || !s.observation) return false
  if (s.status !== 'open' && s.status !== 'in_progress') return false
  return !s.blocks.some((b) => b.isMine)
})

const blocksOf = (profile) => (session.value?.blocks || []).filter((b) => b.profileKey === profile)
const stageBlocks = (st) => (session.value?.blocks || []).filter((b) => st.profiles.includes(b.profileKey))

const delegateOptions = computed(() => {
  const map = Object.fromEntries(ALL_PROFILES.map((p) => [p, []]))
  const taken = new Set((session.value?.blocks || []).map((b) => b.specialistUserId))
  for (const t of specialists.value) {
    const key = t.direction?.profileKey || ''
    if (!t.directionId || !map[key] || taken.has(t.id)) continue
    map[key].push(t)
  }
  return map
})

function stageTabs(st) {
  return st.profiles.filter((p) => blocksOf(p).length || (canDelegate.value && delegateOptions.value[p].length))
}

function activeProfile(st) {
  const tabs = stageTabs(st)
  if (tabs.includes(activeTab[st.key])) return activeTab[st.key]
  const own = tabs.find((p) => blocksOf(p).some((b) => b.isMine))
  return own || (tabs.includes(teacherProfileKey.value) ? teacherProfileKey.value : tabs[0])
}

function stageState(st) {
  const list = stageBlocks(st)
  if (!list.length) return 'empty'
  if (list.every((b) => b.blockStatus === 'completed')) return 'done'
  return 'progress'
}

function profileState(p) {
  const list = blocksOf(p)
  if (!list.length) return 'empty'
  return list.every((b) => b.blockStatus === 'completed') ? 'done' : 'progress'
}

function stageSubtitle(st) {
  const names = [...new Set(stageBlocks(st).map((b) => b.specialistName).filter(Boolean))]
  return names.length ? names.join(' · ') : 'специалисты не подключены'
}

function stageBadge(st) {
  const state = stageState(st)
  if (state === 'done') return 'Сдан'
  if (state === 'progress') return 'В работе'
  return kind.value === 'primary' ? 'Не начат' : 'Нет участников'
}

const conclusionGate = computed(() => {
  const s = session.value
  if (!s) return ''
  if (s.conclusion) return ''
  if (!s.blocks.length) return 'Ни один специалист ещё не провёл диагностику.'
  const pending = s.blocks.filter((b) => b.blockStatus !== 'completed').length
  if (s.observation) return pending ? `Заключение выдаётся после того, как все участники сдали бланки: не сдано ${pending} из ${s.blocks.length}.` : ''
  const parts = []
  if (s.missingStages?.length) parts.push('не пройдены этапы ' + s.missingStages.map((m) => m.title).join(', '))
  if (pending) parts.push(`не сдано бланков: ${pending} из ${s.blocks.length}`)
  return parts.length ? 'Заключение выдаётся после этапов 01–03: ' + parts.join('; ') + '.' : ''
})

const finalState = computed(() => {
  if (session.value?.conclusion) return 'done'
  return conclusionGate.value ? 'empty' : 'progress'
})
const finalBadge = computed(() => (session.value?.conclusion ? 'Выдано' : conclusionGate.value ? 'Ожидает бланков' : 'Можно заключать'))
const finalSubtitle = computed(() => {
  if (kind.value === 'primary') return 'Решение о зачислении и формате занятий'
  if (kind.value === 'final') return 'K = P + C + R + U, результативность курса'
  return 'Промежуточный срез: динамика без расчёта эффективности'
})

const routeTiles = computed(() => [
  ...STAGES.map((st) => {
    const state = stageState(st)
    return {
      key: st.key,
      num: st.num,
      title: st.title,
      state,
      mine: stageBlocks(st).some((b) => b.isMine),
      stateLabel: state === 'done' ? 'сдан' : state === 'progress' ? 'в работе' : (kind.value === 'primary' ? 'не начат' : 'нет участников')
    }
  }),
  { key: 'final', num: '04', title: 'Заключение', state: finalState.value, mine: false, stateLabel: finalBadge.value.toLowerCase() }
])

const baselineFor = (profileKey) => (kind.value === 'primary' ? null : session.value?.baseline?.profiles?.[profileKey] || null)
const sheetAgeGroup = (b) => drafts[b.id]?.value?.ageGroup || session.value?.ageGroup || null

const canEditRaw = (b) => !readonlyAll.value && b.canEdit && b.blockStatus !== 'completed' && !b.resultsHidden
const canEdit = (b) => canEditRaw(b) && !drafts[b.id]?.legacy
const canReopen = (b) => !readonlyAll.value && b.canEdit && b.blockStatus === 'completed'

function blockMeta(b) {
  const parts = []
  if (b.blockStatus === 'completed' && b.completedAt) parts.push('сдан ' + new Date(b.completedAt).toLocaleDateString('ru-RU'))
  if (b.progress) parts.push(`оценено ${b.progress.filled} из ${b.progress.total}`)
  return parts.join(' · ') || 'бланк ещё не заполнялся'
}

function saveStateText(b) {
  const d = drafts[b.id]
  if (!d) return ''
  if (d.busy === 'save') return 'Сохраняем…'
  if (d.dirty) return 'Есть несохранённые изменения'
  if (b.blockStatus === 'completed') return 'Этап сдан'
  if (d.savedAt) return 'Сохранено в ' + d.savedAt
  return b.results ? 'Черновик сохранён' : 'Бланк ещё не сохранялся'
}

function makeDraft(block, s) {
  const legacy = !!block.results && !isMkfResults(block.results)
  return {
    value: isMkfResults(block.results) ? clone(block.results) : emptyMkfResults(s.ageGroup || null),
    legacy,
    dirty: false,
    busy: '',
    errors: [],
    savedAt: ''
  }
}

function syncDrafts(list) {
  const seen = new Set()
  for (const s of list) {
    for (const b of s.blocks || []) {
      seen.add(String(b.id))
      const prev = drafts[b.id]
      if (prev && (prev.dirty || prev.busy)) continue
      const next = makeDraft(b, s)
      if (prev) next.savedAt = prev.savedAt
      drafts[b.id] = next
    }
  }
  for (const id of Object.keys(drafts)) {
    if (!seen.has(id) && !drafts[id].dirty) delete drafts[id]
  }
}

const hasDirty = computed(() => Object.values(drafts).some((d) => d.dirty))

function onSheetChange(b, value) {
  const d = drafts[b.id]
  if (!d) return
  d.value = value
  d.dirty = true
  d.errors = []
}

function restartAsMkf(b) {
  drafts[b.id] = { ...makeDraft({ ...b, results: null }, session.value), dirty: true }
}

function showToast(text, error = false, ms = 3200) {
  toast.text = text
  toast.error = error
  toast.shown = true
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.shown = false }, ms)
}

const errorMessage = (err, fallback) => err?.response?.data?.message || fallback

function stampTime() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

async function saveDraft(b) {
  const d = drafts[b.id]
  if (!d || d.busy) return
  d.busy = 'save'
  d.errors = []
  try {
    const { data } = await api.patch(`/schedule/assignments/${b.id}`, { results: d.value })
    if (isMkfResults(data?.results)) d.value = clone(data.results)
    d.dirty = false
    d.savedAt = stampTime()
    await loadSessions({ quiet: true })
  } catch (err) {
    const payload = err?.response?.data || {}
    d.errors = payload.errors?.length ? payload.errors : [errorMessage(err, 'Не удалось сохранить бланк.')]
  } finally {
    d.busy = ''
  }
}

function withBaselineGoals(b, value) {
  const base = baselineFor(b.profileKey)?.goals || []
  if (kind.value !== 'final' || !base.length) return value
  const status = new Map((value.goals || []).map((g) => [g.id, g.status || null]))
  return { ...value, goals: base.map((g) => ({ id: g.id, text: g.text, status: status.get(g.id) || null })) }
}

async function completeBlock(b) {
  const d = drafts[b.id]
  if (!d || d.busy) return
  d.value = withBaselineGoals(b, d.value)
  const local = completionErrors(b.profileKey, d.value, { kind: kind.value, ageGroup: sheetAgeGroup(b) })
  if (local.length) {
    d.errors = local
    showToast('Бланк заполнен не полностью', true)
    return
  }
  d.busy = 'complete'
  d.errors = []
  try {
    await api.post(`/schedule/assignments/${b.id}/complete`, { results: d.value })
    d.dirty = false
    d.savedAt = stampTime()
    d.busy = ''
    await loadSessions({ quiet: true })
    showToast('Этап сдан — бланк зафиксирован')
  } catch (err) {
    const payload = err?.response?.data || {}
    d.errors = payload.errors?.length ? payload.errors : [errorMessage(err, 'Не удалось сдать этап.')]
  } finally {
    d.busy = ''
  }
}

async function reopenBlock(b) {
  const d = drafts[b.id]
  if (!d || d.busy) return
  d.busy = 'reopen'
  d.errors = []
  try {
    await api.post(`/schedule/assignments/${b.id}/reopen`)
    d.busy = ''
    await loadSessions({ quiet: true })
    showToast('Этап возвращён в работу')
  } catch (err) {
    d.errors = [errorMessage(err, 'Не удалось вернуть этап в работу.')]
  } finally {
    d.busy = ''
  }
}

async function loadSpecialists() {
  try {
    const { data } = await api.get('/schedule/specialists')
    specialists.value = Array.isArray(data) ? data : []
  } catch {
    specialists.value = []
  }
}

async function openBlockFor(p) {
  const teacherId = Number(deleg.pick[p])
  if (!session.value || !teacherId || deleg.busy) return
  deleg.busy = p
  deleg.notes[p] = ''
  try {
    await api.post(`/schedule/sessions/${session.value.id}/delegate`, { specialistUserId: teacherId })
    deleg.pick[p] = ''
    await loadSessions({ quiet: true })
    deleg.notes[p] = 'Блок открыт — заполняйте бланк и сдавайте этап.'
  } catch (err) {
    deleg.notes[p] = errorMessage(err, 'Не удалось открыть блок за преподавателя.')
  } finally {
    deleg.busy = ''
  }
}

function startOwnerEdit(id) {
  deleg.editId = id
  deleg.editPick = ''
  deleg.removeId = 0
}

function askRemove(id) {
  deleg.removeId = id
  deleg.editId = 0
}

async function saveBlockOwner(p, blockId) {
  const teacherId = Number(deleg.editPick)
  if (!teacherId || deleg.busy) return
  deleg.busy = p
  deleg.notes[p] = ''
  try {
    await api.patch(`/schedule/assignments/${blockId}/specialist`, { specialistUserId: teacherId })
    deleg.editId = 0
    deleg.editPick = ''
    await loadSessions({ quiet: true })
    deleg.notes[p] = 'Преподаватель изменён — заполненное в бланке сохранилось.'
  } catch (err) {
    deleg.notes[p] = errorMessage(err, 'Не удалось изменить преподавателя.')
  } finally {
    deleg.busy = ''
  }
}

async function removeBlock(p, blockId) {
  if (deleg.busy) return
  deleg.busy = p
  deleg.notes[p] = ''
  try {
    await api.post(`/schedule/assignments/${blockId}/release`)
    deleg.removeId = 0
    delete drafts[blockId]
    await loadSessions({ quiet: true })
    deleg.notes[p] = 'Блок убран — можно открыть его за нужного преподавателя.'
  } catch (err) {
    deleg.notes[p] = errorMessage(err, 'Не удалось убрать блок.')
  } finally {
    deleg.busy = ''
  }
}

function pickDefaultSession(list) {
  const live = list.filter((s) => s.status !== 'cancelled')
  if (!live.length) return null
  return live.reduce((a, b) => (Number(b.id) > Number(a.id) ? b : a))
}

async function loadSessions({ quiet = false } = {}) {
  const rid = recipient.value?.id
  if (!rid) return
  const seq = ++loadSeq
  if (!quiet) {
    sessionsLoading.value = true
    loadError.value = ''
  }
  try {
    const { data } = await api.get('/schedule/sessions', { params: { recipientId: rid } })
    if (seq !== loadSeq || recipient.value?.id !== rid) return
    const list = Array.isArray(data) ? data : []
    sessions.value = list
    syncDrafts(list)
    if (!list.some((s) => s.id === selectedSessionId.value)) {
      selectedSessionId.value = pickDefaultSession(list)?.id ?? null
    }
  } catch (err) {
    if (!quiet) loadError.value = errorMessage(err, 'Не удалось загрузить диагностики реабилитанта.')
  } finally {
    if (seq === loadSeq) sessionsLoading.value = false
  }
}

function focusStageFor(s) {
  if (!s) return
  const own = STAGES.find((st) => stageBlocks(st).some((b) => b.isMine && b.blockStatus !== 'completed'))
  const pending = STAGES.find((st) => stageBlocks(st).some((b) => b.blockStatus !== 'completed'))
  const target = own?.key || (isTeacher.value ? STAGES.find((st) => stageBlocks(st).some((b) => b.isMine))?.key : null) || pending?.key || 'final'
  for (const key of Object.keys(collapsed)) collapsed[key] = key !== target
  if (s.conclusion || (!conclusionGate.value && s.canConclude)) collapsed.final = false
}

function resetConclusionForm() {
  const c = session.value?.conclusion
  concl.verdict = c?.verdict || ''
  concl.summary = c?.summary || ''
  concl.recommendations = c?.recommendations || ''
  const ev = c?.evaluation
  concl.evaluation = ev
    ? {
        informing: ev.P?.flags?.informing === true,
        consulting: ev.P?.flags?.consulting === true,
        practice: ev.P?.belowPlan ? true : ev.P?.flags?.practice !== false,
        sessionsDone: ev.P?.sessionsDone ?? null,
        satisfaction: ev.U?.points ?? null
      }
    : { informing: false, consulting: false, practice: true, sessionsDone: null, satisfaction: null }
  concl.editing = false
  concl.error = ''
  concl.confirm = ''
}

async function loadEvalPreview() {
  evalPreview.value = null
  evalError.value = ''
  const s = session.value
  if (!s || s.kind !== 'final' || !canWriteConclusion.value) return
  evalLoading.value = true
  try {
    const { data } = await api.get(`/schedule/sessions/${s.id}/evaluation`)
    if (session.value?.id === s.id) evalPreview.value = data
  } catch (err) {
    if (session.value?.id === s.id) evalError.value = errorMessage(err, 'Не удалось рассчитать показатели эффективности.')
  } finally {
    evalLoading.value = false
  }
}

function editConclusion() {
  resetConclusionForm()
  concl.editing = true
  loadEvalPreview()
}

function cancelConclusionEdit() {
  resetConclusionForm()
}

async function submitConclusion(force) {
  const s = session.value
  if (!s || concl.busy) return
  concl.error = ''
  if (!force) concl.confirm = ''
  if (kind.value === 'primary' && !concl.verdict) {
    concl.error = 'Выберите решение по итогам диагностики.'
    return
  }
  if (kind.value === 'final' && ![0, 1, 2].includes(concl.evaluation.satisfaction)) {
    concl.error = 'Отметьте удовлетворённость результатами (U).'
    return
  }
  if (concl.summary.trim().length < 10) {
    concl.error = 'Заключение слишком короткое — минимум 10 символов.'
    return
  }
  concl.busy = true
  try {
    const body = {
      summary: concl.summary.trim(),
      recommendations: concl.recommendations.trim(),
      force: force === true
    }
    if (kind.value === 'primary') body.verdict = concl.verdict
    if (kind.value === 'final') body.evaluation = concl.evaluation
    await api.post(`/schedule/sessions/${s.id}/conclusion`, body)
    concl.confirm = ''
    await loadSessions({ quiet: true })
    resetConclusionForm()
    showToast('Заключение сохранено')
  } catch (err) {
    const payload = err?.response?.data || {}
    if (payload.confirmable && !force) concl.confirm = payload.message
    else concl.error = payload.message || 'Не удалось сохранить заключение.'
  } finally {
    concl.busy = false
  }
}

async function downloadProtocol() {
  const s = session.value
  if (!s || protocolBusy.value) return
  protocolBusy.value = true
  try {
    const res = await api.get(`/schedule/sessions/${s.id}/protocol`, { responseType: 'blob' })
    const disp = res.headers?.['content-disposition'] || ''
    const m = disp.match(/filename\*=UTF-8''([^;]+)/i)
    const name = m ? decodeURIComponent(m[1]) : 'Протокол_МКФ.docx'
    const url = URL.createObjectURL(res.data)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  } catch (err) {
    let message = 'Не удалось сформировать протокол.'
    const data = err?.response?.data
    if (data instanceof Blob) {
      try { message = JSON.parse(await data.text()).message || message } catch { }
    }
    showToast(message, true, 5000)
  } finally {
    protocolBusy.value = false
  }
}

async function selectSession(id) {
  if (id === selectedSessionId.value) return
  selectedSessionId.value = id
  switchNote.value = ''
}

async function startObservation() {
  if (!recipient.value) return
  sessionBusy.value = true
  switchNote.value = ''
  try {
    const { data } = await api.post('/schedule/sessions/observation', { recipientId: recipient.value.id, kind: startKind.value })
    await loadSessions({ quiet: true })
    if (data?.id) selectedSessionId.value = data.id
    switchNote.value = `${KIND_TITLES[startKind.value]} начата — ваш бланк открыт для заполнения.`
  } catch (err) {
    switchNote.value = errorMessage(err, 'Не удалось начать диагностику.')
  } finally {
    sessionBusy.value = false
  }
}

async function joinSelectedSession() {
  const s = session.value
  if (!s) return
  sessionBusy.value = true
  switchNote.value = ''
  try {
    await api.post(`/schedule/sessions/${s.id}/join`)
    await loadSessions({ quiet: true })
    focusStageFor(session.value)
    switchNote.value = 'Вы присоединились к диагностике — ваш бланк открыт для заполнения.'
  } catch (err) {
    switchNote.value = errorMessage(err, 'Не удалось присоединиться к диагностике.')
  } finally {
    sessionBusy.value = false
  }
}

function toggleStage(key) {
  collapsed[key] = !collapsed[key]
  if (key === 'final' && !collapsed.final && kind.value === 'final' && !evalPreview.value && !evalLoading.value && (concl.editing || !session.value?.conclusion)) {
    loadEvalPreview()
  }
}

async function goToStage(key) {
  collapsed[key] = false
  await nextTick()
  document.getElementById('dg-stage-' + key)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function loadRecipientsForStaff() {
  recipientsLoading.value = true
  try {
    const { data } = await api.get('/recipients', { params: { limit: 300 } })
    const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : []
    recipients.value = rows.map(normalizeRecipient)
  } catch {
    recipients.value = []
  } finally {
    recipientsLoading.value = false
  }
}

async function loadRecipientsForTeacher() {
  recipientsLoading.value = true
  try {
    const [sessionsRes, caseloadRes] = await Promise.all([
      api.get('/schedule/sessions'),
      api.get('/recipients', { params: { limit: 300 } }).catch(() => null)
    ])
    const list = Array.isArray(sessionsRes?.data) ? sessionsRes.data : []
    const byId = new Map()
    const observationIds = new Set()
    for (const s of list) {
      if (s.status === 'cancelled' || s.status === 'completed') continue
      const mine = (s.blocks || []).some((b) => b.isMine)
      if (!mine && !s.observation) continue
      const rec = s.recipient
      if (!rec || rec.id == null) continue
      if (!byId.has(rec.id)) byId.set(rec.id, rec)
      if (s.observation) observationIds.add(rec.id)
    }
    const full = await Promise.all([...byId.keys()].map(async (id) => {
      try { return (await api.get('/recipients/' + id)).data } catch { return byId.get(id) }
    }))
    const d = new Date()
    const todayLocal = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const merged = new Map()
    for (const row of full) {
      if (!row || row.id == null) continue
      const present = row.attendanceStatus === 'present' && String(row.attendanceDate) === todayLocal
      if (present || observationIds.has(row.id)) merged.set(row.id, row)
    }
    const payload = caseloadRes?.data
    const caseload = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : []
    for (const row of caseload) {
      if (row && row.id != null && !merged.has(row.id)) merged.set(row.id, row)
    }
    recipients.value = [...merged.values()].map(normalizeRecipient)
  } catch {
    recipients.value = []
  } finally {
    teacherHasList.value = recipients.value.length > 0
    recipientsLoading.value = false
  }
}

async function lockTeacherProfile() {
  const directionId = auth.user?.directionId
  if (!directionId) return
  try {
    const { data } = await api.get('/lists/directions')
    const dir = Array.isArray(data) ? data.find((x) => x.id === directionId) : null
    teacherProfileKey.value = dir?.profileKey || ''
  } catch {
    teacherProfileKey.value = ''
  }
}

async function openPicker() {
  pickerQuery.value = ''
  pickerOpen.value = true
  document.body.classList.add('is-scroll-locked')
  await nextTick()
  if (window.matchMedia?.('(pointer: fine)')?.matches) pickerInput.value?.focus()
}

function closePicker() {
  pickerOpen.value = false
  document.body.classList.remove('is-scroll-locked')
}

async function chooseRecipient(r) {
  closePicker()
  if (recipient.value?.id === r.id) return
  recipient.value = r
  sessions.value = []
  selectedSessionId.value = null
  switchNote.value = ''
  document.title = 'ERP-Р • Диагностика — ' + r.fullName
  await loadSessions()
}

async function openFromParams() {
  const rid = Number(pageStore.params?.recipientId)
  if (!Number.isInteger(rid) || rid <= 0) return
  try {
    const { data } = await api.get('/recipients/' + rid)
    if (data?.id) {
      await chooseRecipient(normalizeRecipient(data))
      const sid = Number(pageStore.params?.sessionId)
      if (Number.isInteger(sid) && sessions.value.some((s) => s.id === sid)) selectedSessionId.value = sid
    }
  } catch { }
}

watch(selectedSessionId, () => {
  deleg.editId = 0
  deleg.removeId = 0
  resetConclusionForm()
  focusStageFor(session.value)
  loadEvalPreview()
})

const blocksSignature = computed(() => (session.value?.blocks || []).map((b) => `${b.id}:${b.blockStatus}`).join(','))
watch(blocksSignature, (next, prev) => {
  if (prev !== undefined && next !== prev && kind.value === 'final' && (evalPreview.value || evalError.value)) loadEvalPreview()
})

const hasEditable = computed(() => (session.value?.blocks || []).some((b) => canEdit(b) || canReopen(b)))
watch(hasEditable, (on) => {
  if (on) document.documentElement.style.setProperty('--fab-offset', '4.25rem')
  else document.documentElement.style.removeProperty('--fab-offset')
}, { immediate: true })

function onKeydown(e) {
  if (e.key === 'Escape' && pickerOpen.value) closePicker()
}

function onBeforeUnload(e) {
  if (!hasDirty.value) return
  e.preventDefault()
  e.returnValue = ''
}

function onVisibility() {
  if (!document.hidden && recipient.value) loadSessions({ quiet: true })
}

onMounted(() => {
  document.title = 'ERP-Р • Диагностика'
  document.documentElement.style.setProperty('--bg-app', '#F7F4ED')
  if (isTeacher.value) {
    loadRecipientsForTeacher()
    if (!sharedAccess.value) lockTeacherProfile()
  } else {
    loadRecipientsForStaff()
  }
  if (sharedAccess.value) loadSpecialists()
  openFromParams()
  pollTimer = window.setInterval(() => {
    if (!document.hidden && recipient.value && !sessionsLoading.value) loadSessions({ quiet: true })
  }, POLL_MS)
  document.addEventListener('keydown', onKeydown)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('beforeunload', onBeforeUnload)
})

onUnmounted(() => {
  clearInterval(pollTimer)
  clearTimeout(toastTimer)
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('beforeunload', onBeforeUnload)
  document.body.classList.remove('is-scroll-locked')
  document.documentElement.style.removeProperty('--bg-app')
  document.documentElement.style.removeProperty('--fab-offset')
})
</script>

<style scoped>
.dg {
  --ink: #1A211A;
  --ink-strong: #0F140F;
  --ink-muted: #4F564A;
  --ink-subtle: #6E7368;
  --paper: #FFFFFF;
  --paper-soft: #F3EEE4;
  --canvas: #F7F4ED;
  --line: #E4DECF;
  --line-soft: #EFEADC;
  --sage-900: #1E2F1E;
  --sage-700: #2F4A2F;
  --sage-500: #5F7E45;
  --sage-100: #E0EBD1;
  --sage-50: #EEF4E2;
  --amber-700: #6F4514;
  --amber-500: #B07223;
  --amber-50: #FBF1DD;
  --rose-700: #6E2B22;
  --rose-500: #B0533F;
  --rose-50: #FAE9E0;
  --blue-700: #1F3D52;
  --blue-50: #E8EFF5;
  --plum-700: #4C2B52;
  --plum-50: #F2E8F5;
  --teal-700: #1E4A4A;
  --teal-50: #E5F0F0;
  --radius: 1.125rem;
  --shadow: 0 0.0625rem 0.125rem rgba(30, 47, 30, 0.04), 0 0.75rem 2rem -1.25rem rgba(30, 47, 30, 0.25);
  --sticky-bottom: 0px;
  max-width: 72rem;
  margin: 0 auto;
  color: var(--ink);
  font-family: "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 0.9375rem;
  line-height: 1.55;
  padding-bottom: 2rem;
}
.dg *, .dg *::before, .dg *::after { box-sizing: border-box; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }

.dg-h2 { font-family: "Lora", Georgia, serif; font-size: 1.125rem; font-weight: 600; margin: 0; color: var(--ink-strong); }
.dg-h4 { font-size: 0.875rem; font-weight: 650; margin: 1rem 0 0.25rem; }
.dg-muted { color: var(--ink-subtle); font-size: 0.875rem; margin: 0.25rem 0; }
.dg-spacer { flex: 1; }

.dg-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem;
  min-height: 2.5rem; padding: 0 1rem;
  border-radius: 0.7rem; border: 1px solid transparent;
  font: inherit; font-weight: 600; font-size: 0.875rem;
  cursor: pointer; white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.dg-btn svg { width: 1rem; height: 1rem; flex: none; }
.dg-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.dg-btn--primary { background: var(--sage-700); color: #F4F8EC; }
.dg-btn--primary:hover:not(:disabled) { background: var(--sage-900); }
.dg-btn--secondary { background: var(--paper); border-color: var(--line); color: var(--ink); }
.dg-btn--secondary:hover:not(:disabled) { background: var(--paper-soft); }
.dg-btn--ghost { background: transparent; border-color: var(--line); color: var(--sage-700); }
.dg-btn--ghost:hover:not(:disabled) { background: var(--sage-50); }
.dg-btn--danger { background: var(--rose-500); color: #fff; }
.dg-btn--sm { min-height: 2.125rem; padding: 0 0.75rem; font-size: 0.8125rem; }
.dg-btn--lg { min-height: 3.25rem; padding: 0 1.75rem; font-size: 1rem; border-radius: 0.9rem; }
.dg-link { background: none; border: none; padding: 0; font: inherit; font-size: 0.8125rem; font-weight: 600; color: var(--sage-700); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.dg-link--danger { color: var(--rose-500); }
.dg-select {
  min-height: 2.5rem; padding: 0 2rem 0 0.75rem;
  border: 1px solid var(--line); border-radius: 0.7rem; background: var(--paper);
  font: inherit; font-size: 0.875rem; color: var(--ink);
  max-width: 100%;
}

.dg-gate { position: relative; display: flex; align-items: center; justify-content: center; min-height: 70vh; padding: 2rem 0; }

.dg-gate-card {
  position: relative; overflow: hidden;
  display: flex; align-items: center; gap: 3rem;
  width: 100%; max-width: 65rem;
  padding: 3.5rem 4rem;
  background:
    radial-gradient(120% 150% at 14% 50%, var(--sage-50) 0%, rgba(238, 244, 226, 0) 55%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(255, 255, 255, 0.9));
  border: 1px solid rgba(228, 222, 207, 0.8); border-radius: 1.875rem;
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.8) inset, 0 2px 4px rgba(30, 47, 30, 0.04), 0 40px 80px -40px rgba(30, 47, 30, 0.35);
  backdrop-filter: blur(6px);
}
.dg-gate-watermark {
  position: absolute; right: -2rem; top: -1.5rem;
  width: 15rem; height: 15rem;
  stroke: var(--sage-500); stroke-width: 1.2; opacity: 0.08;
  pointer-events: none;
}
.dg-gate-iconwrap {
  position: relative; flex: none;
  width: 12.5rem; height: 12.5rem; border-radius: 50%;
  display: grid; place-items: center;
  background: radial-gradient(circle, rgba(95, 126, 69, 0.16) 0%, rgba(95, 126, 69, 0.06) 54%, rgba(95, 126, 69, 0) 72%);
}
.dg-gate-iconwrap::before {
  content: ""; position: absolute; inset: 0.5rem; border-radius: 50%;
  border: 1px solid rgba(95, 126, 69, 0.12);
}
.dg-gate-dot { position: absolute; width: 0.3rem; height: 0.3rem; border-radius: 50%; background: #A7AD9F; }
.dg-gate-dot--a { top: 0.9rem; right: 1.6rem; }
.dg-gate-dot--b { bottom: 1.4rem; left: 1.1rem; width: 0.22rem; height: 0.22rem; }
.dg-gate-dot--c { bottom: 0.6rem; left: 2.3rem; }
.dg-gate-icon {
  position: relative;
  width: 9.5rem; height: 9.5rem; border-radius: 50%;
  display: grid; place-items: center; color: #fff;
  background: radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.18) 0%, rgba(255, 255, 255, 0) 45%), linear-gradient(155deg, var(--sage-500) 0%, var(--sage-900) 100%);
  box-shadow: 0 20px 40px -14px rgba(30, 47, 30, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.15);
}
.dg-gate-icon svg { width: 4.25rem; height: 4.25rem; }
.dg-gate-body { position: relative; min-width: 0; }
.dg-gate-title { font-size: 2rem; font-weight: 700; letter-spacing: -0.02em; margin: 0 0 0.75rem; color: var(--ink-strong); }
.dg-gate-text { font-size: 1.0625rem; color: var(--ink-subtle); max-width: 29rem; margin: 0 0 1.75rem; }
.dg-gate-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 1rem 1.5rem; }
.dg-gate-actions .dg-btn--lg { box-shadow: 0 12px 24px -12px rgba(30, 47, 30, 0.55); }
.dg-gate-divider { width: 1px; height: 2rem; background: var(--line); }
.dg-gate-search-link {
  display: inline-flex; align-items: center; gap: 0.5rem;
  padding: 0.4rem 0.25rem; border: none; background: none;
  font: inherit; font-size: 0.875rem; color: var(--ink-subtle); cursor: pointer;
  border-radius: 0.5rem;
}
.dg-gate-search-link svg { width: 1rem; height: 1rem; }
.dg-gate-search-link:hover { color: var(--sage-700); }
.dg-gate-search-link:focus-visible { outline: 2px solid var(--sage-700); outline-offset: 2px; }

.dg-hero {
  display: flex; align-items: center; gap: 1.25rem;
  padding: 1.25rem 1.5rem;
  background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.dg-avatar {
  flex: none; width: 4rem; height: 4rem; border-radius: 50%;
  display: grid; place-items: center;
  background: linear-gradient(155deg, var(--sage-500), var(--sage-900)); color: #F4F8EC;
  font-family: "Lora", Georgia, serif; font-size: 1.375rem; font-weight: 600;
}
.dg-identity { flex: 1; min-width: 0; }
.dg-eyebrow { font-size: 0.75rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--sage-500); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dg-name-row { display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
.dg-name { font-family: "Lora", Georgia, serif; font-size: 1.625rem; font-weight: 600; margin: 0.1rem 0; color: var(--ink-strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.dg-switch { flex: none; display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.3rem 0.65rem; border: 1px solid var(--line); border-radius: 999px; background: var(--paper); font: inherit; font-size: 0.8125rem; font-weight: 600; color: var(--ink-muted); cursor: pointer; }
.dg-switch svg { width: 0.875rem; height: 0.875rem; }
.dg-switch:hover { background: var(--paper-soft); }
.dg-meta { display: flex; flex-wrap: wrap; gap: 0.2rem 0.9rem; font-size: 0.8125rem; color: var(--ink-subtle); }
.dg-meta span { white-space: nowrap; }
.dg-hero-side { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 0.6rem; }
.dg-progress { width: 12rem; }
.dg-progress-label { font-size: 0.75rem; color: var(--ink-subtle); }
.dg-progress-value { font-family: "Lora", Georgia, serif; font-size: 1.5rem; font-weight: 600; line-height: 1.2; }
.dg-progress-value span { font-size: 1rem; color: var(--ink-subtle); }
.dg-progress-track { height: 0.375rem; border-radius: 999px; background: var(--line-soft); overflow: hidden; margin-top: 0.25rem; }
.dg-progress-fill { height: 100%; background: var(--sage-500); border-radius: inherit; transition: width 0.3s ease; }

.dg-history { margin-top: 1rem; padding: 1rem 1.25rem; background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius); }
.dg-history-head { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.75rem; }
.dg-count { min-width: 1.5rem; height: 1.5rem; padding: 0 0.4rem; border-radius: 999px; display: grid; place-items: center; background: var(--paper-soft); font-size: 0.75rem; font-weight: 700; color: var(--ink-muted); }
.dg-history-row { display: flex; align-items: flex-start; gap: 1rem; }
.dg-tabs { flex: 1; min-width: 0; display: flex; gap: 0.5rem; overflow-x: auto; padding-bottom: 0.25rem; scrollbar-width: thin; }
.dg-tab {
  flex: none; display: flex; align-items: center; gap: 0.6rem;
  min-width: 11rem; padding: 0.5rem 0.75rem;
  border: 1px solid var(--line); border-radius: 0.8rem; background: var(--paper);
  font: inherit; text-align: left; cursor: pointer;
}
.dg-tab.is-active { border-color: var(--sage-700); box-shadow: inset 0 0 0 1px var(--sage-700); background: var(--sage-50); }
.dg-tab-num { width: 1.75rem; height: 1.75rem; border-radius: 0.5rem; display: grid; place-items: center; background: var(--paper-soft); font-size: 0.75rem; font-weight: 700; color: var(--ink-muted); }
.dg-tab.is-done .dg-tab-num { background: var(--sage-100); color: var(--sage-700); }
.dg-tab.is-live .dg-tab-num { background: var(--amber-50); color: var(--amber-700); }
.dg-tab-body { display: flex; flex-direction: column; min-width: 0; }
.dg-tab-kind { font-weight: 650; font-size: 0.875rem; }
.dg-tab-meta { font-size: 0.75rem; color: var(--ink-subtle); white-space: nowrap; }
.dg-empty-inline { color: var(--ink-subtle); font-size: 0.875rem; margin: 0.5rem 0; }
.dg-history-actions { flex: none; display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; justify-content: flex-end; }
.dg-start { display: flex; gap: 0.5rem; }
.dg-note { margin: 0.6rem 0 0; font-size: 0.8125rem; color: var(--ink-muted); }
.dg-note--error { color: var(--rose-700); }

.dg-blank { margin-top: 1rem; padding: 1.5rem; background: var(--paper); border: 1px dashed var(--line); border-radius: var(--radius); }
.dg-blank p { margin: 0.5rem 0 0; color: var(--ink-subtle); }

.dg-banner { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin: 1rem 0 0; padding: 0.7rem 0.9rem; border-radius: 0.8rem; font-size: 0.875rem; }
.dg-banner svg { width: 1.125rem; height: 1.125rem; flex: none; }
.dg-banner span { flex: 1; min-width: 12rem; }
.dg-banner--muted { background: var(--paper-soft); color: var(--ink-muted); }
.dg-banner--warn { background: var(--amber-50); color: var(--amber-700); }
.dg-banner--lock { background: var(--paper-soft); color: var(--ink-muted); margin: 0 0 1rem; }

.dg-route { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.6rem; margin-top: 1rem; }
.dg-tile {
  display: flex; flex-direction: column; align-items: flex-start; gap: 0.1rem;
  padding: 0.7rem 0.85rem; min-width: 0;
  border: 1px solid var(--line); border-radius: 0.9rem; background: var(--paper);
  font: inherit; text-align: left; cursor: pointer;
}
.dg-tile-num { font-size: 0.75rem; font-weight: 700; color: var(--ink-subtle); }
.dg-tile-name { font-weight: 650; font-size: 0.875rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.dg-tile-state { font-size: 0.75rem; color: var(--ink-subtle); }
.dg-tile.is-done { background: var(--sage-50); border-color: var(--sage-100); }
.dg-tile.is-done .dg-tile-state { color: var(--sage-700); font-weight: 600; }
.dg-tile.is-progress .dg-tile-state { color: var(--amber-700); font-weight: 600; }
.dg-tile.is-mine { box-shadow: inset 0 0 0 1px var(--sage-500); }

.dg-stage { margin-top: 1rem; background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow); }
.dg-stage-head {
  width: 100%; display: flex; align-items: center; gap: 0.9rem;
  padding: 1rem 1.25rem; border: none; background: none; border-radius: var(--radius);
  font: inherit; text-align: left; cursor: pointer;
}
.dg-stage-num { flex: none; width: 2.5rem; height: 2.5rem; border-radius: 0.75rem; display: grid; place-items: center; font-weight: 700; font-family: "Lora", Georgia, serif; }
.tone-blue .dg-stage-num { background: var(--blue-50); color: var(--blue-700); }
.tone-amber .dg-stage-num { background: var(--amber-50); color: var(--amber-700); }
.tone-plum .dg-stage-num { background: var(--plum-50); color: var(--plum-700); }
.tone-teal .dg-stage-num { background: var(--teal-50); color: var(--teal-700); }
.dg-stage-info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.dg-stage-title { font-weight: 650; font-size: 1.0625rem; }
.dg-stage-sub { font-size: 0.8125rem; color: var(--ink-subtle); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dg-badge { flex: none; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; background: var(--paper-soft); color: var(--ink-muted); white-space: nowrap; }
.dg-badge.is-done { background: var(--sage-100); color: var(--sage-700); }
.dg-badge.is-progress { background: var(--amber-50); color: var(--amber-700); }
.dg-chevron { flex: none; width: 1.125rem; height: 1.125rem; color: var(--ink-subtle); transition: transform 0.2s ease; }
.dg-stage.is-collapsed .dg-chevron { transform: rotate(-90deg); }
.dg-stage-body { padding: 0 1.25rem 1.25rem; border-top: 1px solid var(--line-soft); padding-top: 1rem; }

.dg-subtabs { display: flex; gap: 0.4rem; margin-bottom: 1rem; overflow-x: auto; }
.dg-subtab {
  flex: none; display: inline-flex; align-items: center; gap: 0.45rem;
  min-height: 2.25rem; padding: 0 0.9rem;
  border: 1px solid var(--line); border-radius: 999px; background: var(--paper);
  font: inherit; font-size: 0.875rem; font-weight: 600; color: var(--ink-muted); cursor: pointer;
}
.dg-subtab.is-active { background: var(--sage-700); border-color: var(--sage-700); color: #F4F8EC; }
.dg-subtab-dot { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--line); }
.dg-subtab-dot.is-done { background: var(--sage-500); }
.dg-subtab-dot.is-progress { background: var(--amber-500); }

.dg-panel-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.25rem 0.75rem; margin-bottom: 0.75rem; }
.dg-panel-title { font-family: "Lora", Georgia, serif; font-size: 1.0625rem; font-weight: 600; margin: 0; }
.dg-panel-sub { font-size: 0.8125rem; color: var(--ink-subtle); }

.dg-delegate { margin-bottom: 1rem; padding: 0.75rem 0.9rem; border-radius: 0.8rem; background: var(--canvas); border: 1px solid var(--line-soft); }
.dg-delegate-title { font-size: 0.8125rem; font-weight: 650; margin-bottom: 0.5rem; }
.dg-delegate-row { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; margin-top: 0.4rem; }
.dg-delegate-name { font-size: 0.875rem; flex: 1; min-width: 12rem; }

.dg-block { border: 1px solid var(--line); border-radius: 1rem; padding: 1rem; margin-top: 0.75rem; background: var(--paper); }
.dg-block.is-mine { border-color: #C9DBB2; }
.dg-block-head { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.9rem; }
.dg-block-av { flex: none; width: 2.25rem; height: 2.25rem; border-radius: 50%; display: grid; place-items: center; background: var(--paper-soft); font-size: 0.8125rem; font-weight: 700; color: var(--ink-muted); }
.dg-block-who { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.dg-block-who b { font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dg-block-who span { font-size: 0.78rem; color: var(--ink-subtle); }
.dg-pill { flex: none; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
.dg-pill.is-done { background: var(--sage-100); color: var(--sage-700); }
.dg-pill.is-progress { background: var(--amber-50); color: var(--amber-700); }
.dg-block-hidden { padding: 0.6rem 0; }
.dg-legacy { padding: 0.8rem 0.9rem; border-radius: 0.8rem; background: var(--amber-50); color: var(--amber-700); font-size: 0.875rem; }
.dg-legacy p { margin: 0 0 0.6rem; }
.dg-errors { margin: 0.75rem 0 0; padding: 0.6rem 0.9rem 0.6rem 1.75rem; border-radius: 0.7rem; background: var(--rose-50); color: var(--rose-700); font-size: 0.8125rem; }

.dg-block-actions {
  position: sticky; bottom: var(--sticky-bottom); z-index: 5;
  display: flex; align-items: center; gap: 0.6rem;
  height: 4rem; margin: 1rem -1rem -1rem; padding: 0 1rem;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(6px);
  border-top: 1px solid var(--line-soft);
  border-radius: 0 0 1rem 1rem;
}
.dg-save-state { font-size: 0.8125rem; color: var(--ink-subtle); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.dg-save-state.is-dirty { color: var(--amber-700); font-weight: 600; }

.dg-authors { margin-bottom: 1rem; }
.dg-authors-label { font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--ink-subtle); margin-bottom: 0.4rem; }
.dg-authors ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.4rem; }
.dg-authors li { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.3rem 0.65rem; border-radius: 999px; background: var(--paper-soft); font-size: 0.8125rem; }
.dg-authors li small { color: var(--ink-subtle); }
.dg-authors-dot { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--amber-500); }
.dg-authors li.is-done .dg-authors-dot { background: var(--sage-500); }

.dg-concl-text { white-space: pre-wrap; margin: 0; }
.dg-concl-eval { margin: 0.25rem 0 0.5rem; }
.dg-concl-foot { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-top: 1rem; padding-top: 0.75rem; border-top: 1px solid var(--line-soft); }
.dg-verdict-pill { display: inline-block; padding: 0.35rem 0.8rem; border-radius: 999px; font-weight: 650; font-size: 0.875rem; margin-bottom: 0.75rem; }
.dg-verdict-pill.is-recommended { background: var(--sage-100); color: var(--sage-700); }
.dg-verdict-pill.is-trial { background: var(--amber-50); color: var(--amber-700); }
.dg-verdict-pill.is-rejected { background: var(--rose-50); color: var(--rose-700); }

.dg-concl-form { display: flex; flex-direction: column; }
.dg-fieldset { border: none; padding: 0; margin: 0 0 1rem; min-width: 0; }
.dg-legend { display: block; font-weight: 650; font-size: 0.875rem; margin: 0 0 0.5rem; padding: 0; }
.dg-verdicts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; }
.dg-verdict {
  display: flex; flex-direction: column; align-items: flex-start; gap: 0.15rem;
  padding: 0.75rem 0.9rem; border: 1px solid var(--line); border-radius: 0.8rem; background: var(--paper);
  font: inherit; text-align: left; cursor: pointer;
}
.dg-verdict-title { font-weight: 650; }
.dg-verdict-sub { font-size: 0.78rem; color: var(--ink-subtle); }
.dg-verdict.is-on.tone-yes { border-color: var(--sage-700); background: var(--sage-50); box-shadow: inset 0 0 0 1px var(--sage-700); }
.dg-verdict.is-on.tone-wait { border-color: var(--amber-500); background: var(--amber-50); box-shadow: inset 0 0 0 1px var(--amber-500); }
.dg-verdict.is-on.tone-no { border-color: var(--rose-500); background: var(--rose-50); box-shadow: inset 0 0 0 1px var(--rose-500); }
.dg-textarea {
  width: 100%; margin-bottom: 1rem; padding: 0.65rem 0.8rem;
  border: 1px solid var(--line); border-radius: 0.75rem; background: var(--paper);
  font: inherit; color: inherit; resize: vertical; line-height: 1.5;
}
.dg-textarea:focus, .dg-select:focus { outline: none; border-color: var(--sage-500); box-shadow: 0 0 0 3px rgba(95, 126, 69, 0.22); }
.dg-concl-actions { display: flex; align-items: center; gap: 0.6rem; margin-top: 0.25rem; }

.dg-modal-backdrop { position: fixed; inset: 0; z-index: 400; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(15, 20, 15, 0.45); backdrop-filter: blur(4px); }
.dg-modal { width: 100%; max-width: 36rem; max-height: min(42rem, 90vh); display: flex; flex-direction: column; background: var(--paper); border-radius: var(--radius); box-shadow: 0 1rem 3rem rgba(15, 20, 15, 0.25); overflow: hidden; }
.dg-modal-head { display: flex; align-items: center; gap: 0.75rem; padding: 1rem 1.25rem 0.75rem; }
.dg-modal-head .dg-h2 { flex: 1; }
.dg-modal-close { width: 2.25rem; height: 2.25rem; display: grid; place-items: center; border: none; border-radius: 0.6rem; background: none; color: var(--ink-subtle); cursor: pointer; }
.dg-modal-close:hover { background: var(--paper-soft); }
.dg-modal-close svg { width: 1.0625rem; height: 1.0625rem; }
.dg-modal-search { padding: 0 1.25rem 0.75rem; }
.dg-modal-search input { width: 100%; min-height: 2.75rem; padding: 0 0.9rem; border: 1px solid var(--line); border-radius: 0.75rem; font: inherit; }
.dg-modal-search input:focus { outline: none; border-color: var(--sage-500); box-shadow: 0 0 0 3px rgba(95, 126, 69, 0.22); }
.dg-modal-list { flex: 1; overflow-y: auto; padding: 0 0.75rem 0.75rem; }
.dg-modal-empty { padding: 1.5rem; text-align: center; }
.dg-person { width: 100%; display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 0.6rem; border: none; border-radius: 0.75rem; background: none; font: inherit; text-align: left; cursor: pointer; }
.dg-person:hover { background: var(--paper-soft); }
.dg-person.is-selected { background: var(--sage-50); }
.dg-person-av { flex: none; width: 2.5rem; height: 2.5rem; border-radius: 50%; display: grid; place-items: center; background: var(--sage-100); color: var(--sage-700); font-weight: 700; font-size: 0.875rem; }
.dg-person-body { display: flex; flex-direction: column; min-width: 0; }
.dg-person-name { font-weight: 600; }
.dg-person-meta { font-size: 0.78rem; color: var(--ink-subtle); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.dg-toast {
  position: fixed; left: 50%; bottom: calc(1.5rem + var(--fab-offset, 0rem)); translate: -50% 0;
  z-index: 450; max-width: 22rem; padding: 0.75rem 1rem;
  border-radius: 0.75rem; background: var(--sage-900); color: #F4F8EC;
  box-shadow: 0 0.75rem 2.5rem rgba(30, 47, 30, 0.2);
  font-size: 0.875rem;
  opacity: 0; transform: translateY(0.5rem); pointer-events: none;
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.dg-toast.is-shown { opacity: 1; transform: translateY(0); }
.dg-toast.is-error { background: var(--rose-700); }

@media (max-width: 64rem) {
  .dg-route { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 48rem) {
  .dg { --sticky-bottom: var(--safe-bottom, 0px); font-size: 0.9375rem; }
  .dg-gate-card { flex-direction: column; gap: 1.5rem; padding: 2.25rem 1.5rem; text-align: center; }
  .dg-gate-text { margin-left: auto; margin-right: auto; }
  .dg-gate-iconwrap { width: 10rem; height: 10rem; }
  .dg-gate-icon { width: 7.5rem; height: 7.5rem; }
  .dg-gate-icon svg { width: 3.25rem; height: 3.25rem; }
  .dg-gate-title { font-size: 1.5rem; }
  .dg-gate-actions { flex-direction: column; gap: 0.75rem; }
  .dg-gate-divider { display: none; }
  .dg-gate-watermark { width: 10rem; height: 10rem; right: -1.5rem; top: -1rem; }
  .dg-hero { flex-wrap: wrap; padding: 1rem; gap: 0.9rem; }
  .dg-avatar { width: 3.25rem; height: 3.25rem; font-size: 1.125rem; }
  .dg-name { font-size: 1.25rem; white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: anywhere; }
  .dg-name-row { align-items: flex-start; }
  .dg-hero-side { width: 100%; flex-direction: row; align-items: center; justify-content: space-between; }
  .dg-progress { width: auto; flex: 1; max-width: 11rem; }
  .dg-history { padding: 0.9rem; }
  .dg-history-row { flex-direction: column; align-items: stretch; }
  .dg-tabs { width: 100%; }
  .dg-history-actions { justify-content: stretch; }
  .dg-start { width: 100%; }
  .dg-start .dg-select { flex: 1; min-width: 0; }
  .dg-route { display: flex; overflow-x: auto; gap: 0.5rem; scrollbar-width: none; }
  .dg-route::-webkit-scrollbar { display: none; }
  .dg-tile { flex: none; width: 9.5rem; }
  .dg-stage-head { padding: 0.85rem 0.9rem; gap: 0.7rem; }
  .dg-stage-num { width: 2.125rem; height: 2.125rem; font-size: 0.875rem; }
  .dg-stage-title { font-size: 1rem; }
  .dg-stage-body { padding: 0.85rem 0.75rem 0.9rem; }
  .dg-block { padding: 0.75rem; }
  .dg-block-actions { margin: 0.9rem -0.75rem -0.75rem; padding: 0 0.75rem; height: 3.75rem; gap: 0.5rem; }
  .dg-save-state { display: none; }
  .dg-block-actions .dg-btn { flex: 1; padding: 0 0.6rem; }
  .dg-block-actions .dg-spacer { display: none; }
  .dg-verdicts { grid-template-columns: minmax(0, 1fr); }
  .dg-modal-backdrop { align-items: flex-end; padding: 0; }
  .dg-modal { max-width: none; max-height: 88vh; border-radius: 1.25rem 1.25rem 0 0; }
  .dg-toast { left: 1rem; right: 1rem; max-width: none; translate: none; top: calc(var(--safe-top, 0px) + 4.25rem); bottom: auto; }
}
</style>
