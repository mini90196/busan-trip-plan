(() => {
  const CATEGORIES = [
    { key: 'all', label: '全部類型' },
    { key: 'food', label: '美食' },
    { key: 'spot', label: '景點' },
    { key: 'cafe', label: '咖啡甜點' },
    { key: 'transport', label: '交通住宿' },
    { key: 'shopping', label: '購物' },
    { key: 'relax', label: '漫步放鬆' }
  ];

  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label]));

  const GUEST_NAMES = [
    '海雲台旅人',
    '廣安里海鷗',
    '青沙浦散步者',
    '甘川小王子',
    '機張海風',
    '南浦美食家',
    '松島纜車客',
    '釜山咖啡迷'
  ];

  const GUEST_COLORS = [
    '#456f8c',
    '#c4745a',
    '#5c7d6d',
    '#7d7398',
    '#a68966',
    '#5f86a1',
    '#b86b77'
  ];

  const MEMBER_COLORS = [
    'ocean',
    'terracotta',
    'sage',
    'lavender',
    'rose',
    'sand',
    'sky',
    'olive'
  ];

  // Persistent anonymous guest identity (no login required)
  const IDENTITY_KEY = 'busan_guest_identity_v1';
  const identity = loadOrCreateIdentity();

  const state = {
    itinerary: null,
    storage: 'local',
    presence: { onlineCount: 0, users: [] },
    connectionStatus: 'connecting', // connecting | online | offline
    selectedDayId: 'all',
    selectedCategory: 'all',
    editingItem: null, // { dayId, itemId }
    addingInDayId: null,
    editingMemberId: null, // member.id | '__new__' | null
    editingMemberColor: 'ocean',
    modalAccent: 'ocean',
    dragPayload: null
  };

  // DOM Elements
  const els = {
    statusLamp: document.getElementById('statusLamp'),
    presenceBtn: document.getElementById('presenceBtn'),
    presenceLabel: document.getElementById('presenceLabel'),
    presenceAvatars: document.getElementById('presenceAvatars'),
    presencePopover: document.getElementById('presencePopover'),
    popoverSyncBadge: document.getElementById('popoverSyncBadge'),
    presenceList: document.getElementById('presenceList'),
    nicknameForm: document.getElementById('nicknameForm'),
    nicknameInput: document.getElementById('nicknameInput'),
    tripTitle: document.getElementById('tripTitle'),
    tripSubtitle: document.getElementById('tripSubtitle'),
    memberTags: document.getElementById('memberTags'),
    statDays: document.getElementById('statDays'),
    statItems: document.getElementById('statItems'),
    statDone: document.getElementById('statDone'),
    dayFilterPills: document.getElementById('dayFilterPills'),
    categoryFilterPills: document.getElementById('categoryFilterPills'),
    daysGrid: document.getElementById('daysGrid'),
    addDayBtn: document.getElementById('addDayBtn'),
    copyTextBtn: document.getElementById('copyTextBtn'),
    resetBtn: document.getElementById('resetBtn'),
    storageModeText: document.getElementById('storageModeText'),
    lastUpdatedText: document.getElementById('lastUpdatedText'),
    toast: document.getElementById('toast'),
    dayModal: document.getElementById('dayModal'),
    dayModalTitle: document.getElementById('dayModalTitle'),
    dayModalForm: document.getElementById('dayModalForm'),
    dayModalId: document.getElementById('dayModalId'),
    dayTitleInput: document.getElementById('dayTitleInput'),
    dayDateInput: document.getElementById('dayDateInput'),
    dayKoreanInput: document.getElementById('dayKoreanInput'),
    accentPicker: document.getElementById('accentPicker'),
    deleteDayFromModal: document.getElementById('deleteDayFromModal'),
    closeDayModal: document.getElementById('closeDayModal'),
    cancelDayModal: document.getElementById('cancelDayModal'),
    confirmModal: document.getElementById('confirmModal'),
    confirmTitle: document.getElementById('confirmTitle'),
    confirmMessage: document.getElementById('confirmMessage'),
    closeConfirmModal: document.getElementById('closeConfirmModal'),
    cancelConfirmBtn: document.getElementById('cancelConfirmBtn'),
    acceptConfirmBtn: document.getElementById('acceptConfirmBtn')
  };

  let eventSource = null;
  let syncTimer = null;
  let syncMode = 'sse'; // 'sse' | 'vercel'
  let activeEditingDayId = null;
  let pendingConfirmAction = null;
  let toastTimer = null;

  function loadOrCreateIdentity() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(IDENTITY_KEY) || 'null');
      if (saved && saved.clientId && saved.name && saved.color) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }

    const storedName = (() => {
      try {
        return localStorage.getItem('busan_preferred_nickname') || '';
      } catch {
        return '';
      }
    })();

    const created = {
      clientId: `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: storedName || GUEST_NAMES[Math.floor(Math.random() * GUEST_NAMES.length)],
      color: GUEST_COLORS[Math.floor(Math.random() * GUEST_COLORS.length)]
    };

    try {
      sessionStorage.setItem(IDENTITY_KEY, JSON.stringify(created));
    } catch {
      // ignore
    }
    return created;
  }

  function saveIdentity() {
    try {
      sessionStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
      localStorage.setItem('busan_preferred_nickname', identity.name);
    } catch {
      // ignore
    }
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2400);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatTimestamp(iso) {
    if (!iso) return '尚無編輯紀錄';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '已同步';
    const mm = pad2(d.getMonth() + 1);
    const dd = pad2(d.getDate());
    const hh = pad2(d.getHours());
    const min = pad2(d.getMinutes());
    return `${mm}/${dd} ${hh}:${min}`;
  }

  // Auto-detect backend mode: Vercel Serverless (/api/sync) vs Node SSE (/api/events)
  async function connectRealtime() {
    state.connectionStatus = 'connecting';
    renderPresence();

    try {
      const res = await fetch('/api/healthz', { cache: 'no-store' });
      if (res.ok) {
        const info = await res.json();
        if (info && info.mode === 'vercel') {
          syncMode = 'vercel';
          startVercelSync();
          return;
        }
      }
    } catch {
      // Fallback to SSE
    }

    syncMode = 'sse';
    startSseSync();
  }

  function startSseSync() {
    if (eventSource) {
      eventSource.close();
    }

    const params = new URLSearchParams({
      clientId: identity.clientId,
      name: identity.name,
      color: identity.color
    });

    eventSource = new EventSource(`/api/events?${params.toString()}`);

    eventSource.addEventListener('init', (evt) => {
      const payload = JSON.parse(evt.data);
      state.connectionStatus = 'online';
      state.itinerary = payload.itinerary;
      state.storage = payload.storage || 'local';
      state.presence = payload.presence || { onlineCount: 1, users: [] };
      renderAll();
    });

    eventSource.addEventListener('itinerary', (evt) => {
      const incoming = JSON.parse(evt.data);
      state.itinerary = incoming;
      renderHeaderAndStats();
      renderFilters();
      renderDaysGrid();
    });

    eventSource.addEventListener('presence', (evt) => {
      state.presence = JSON.parse(evt.data);
      state.connectionStatus = 'online';
      renderPresence();
      renderLiveEditorBadges();
    });

    eventSource.onopen = () => {
      state.connectionStatus = 'online';
      renderPresence();
    };

    eventSource.onerror = () => {
      state.connectionStatus = 'offline';
      renderPresence();
    };
  }

  async function runVercelSyncOnce() {
    if (document.visibilityState === 'hidden' && state.itinerary) {
      return;
    }
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: identity.clientId,
          name: identity.name,
          color: identity.color,
          editingDayId: activeEditingDayId,
          knownUpdatedAt: state.itinerary?.updatedAt || ''
        })
      });
      if (!res.ok) throw new Error('Sync failed');
      const data = await res.json();
      state.connectionStatus = 'online';
      if (data.storage) state.storage = data.storage;
      if (data.presence) state.presence = data.presence;

      const isFirstLoad = !state.itinerary;
      if (data.changed && data.itinerary) {
        state.itinerary = data.itinerary;
        if (isFirstLoad) {
          renderAll();
        } else {
          renderHeaderAndStats();
          renderFilters();
          // Avoid disrupting active inline item editing unless remote truly changed
          if (!state.editingItem && !state.addingInDayId) {
            renderDaysGrid();
          }
          renderPresence();
          renderLiveEditorBadges();
        }
      } else {
        renderPresence();
        renderLiveEditorBadges();
      }
    } catch {
      state.connectionStatus = 'offline';
      renderPresence();
    }
  }

  function startVercelSync() {
    if (syncTimer) clearInterval(syncTimer);
    runVercelSyncOnce();
    syncTimer = setInterval(runVercelSyncOnce, 3500);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        runVercelSyncOnce();
      }
    });

    window.addEventListener('pagehide', () => {
      const body = JSON.stringify({ clientId: identity.clientId, leave: true });
      if (navigator.sendBeacon) {
        const blob = new Blob([body], { type: 'application/json' });
        navigator.sendBeacon('/api/presence?leave=1', blob);
      }
    });
  }

  async function reportPresence(patch) {
    if (patch.editingDayId !== undefined) {
      activeEditingDayId = patch.editingDayId || null;
    }
    try {
      const res = await fetch('/api/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: identity.clientId,
          name: identity.name,
          color: identity.color,
          editingDayId: activeEditingDayId,
          ...patch
        })
      });
      if (res.ok && syncMode === 'vercel') {
        const data = await res.json();
        if (data.presence) {
          state.presence = data.presence;
          renderPresence();
          renderLiveEditorBadges();
        }
      }
    } catch {
      // ignore transient network errors
    }
  }

  async function persistItinerary(toastMsg) {
    if (!state.itinerary) return;
    const payload = {
      ...state.itinerary,
      updatedBy: identity.name
    };
    state.itinerary.updatedAt = new Date().toISOString();
    state.itinerary.updatedBy = identity.name;

    // Optimistic UI render
    renderHeaderAndStats();
    renderFilters();
    renderDaysGrid();

    try {
      const res = await fetch('/api/itinerary', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Save failed');
      const saved = await res.json();
      if (saved?.itinerary?.updatedAt) {
        state.itinerary.updatedAt = saved.itinerary.updatedAt;
      }
      if (toastMsg) showToast(toastMsg);
    } catch {
      showToast('同步失敗，請檢查連線');
    }
  }

  function renderAll() {
    renderPresence();
    renderHeaderAndStats();
    renderFilters();
    renderDaysGrid();
  }

  function renderPresence() {
    const users = state.presence.users || [];
    const count = state.presence.onlineCount || users.length;

    els.statusLamp.className = 'status-lamp';
    if (state.connectionStatus === 'online') {
      els.statusLamp.classList.add('is-online');
      els.presenceLabel.textContent = count > 1 ? `${count} 人在線上` : '你在線上 · 1 人';
      els.popoverSyncBadge.textContent = '即時同步中';
    } else if (state.connectionStatus === 'connecting') {
      els.statusLamp.classList.add('is-connecting');
      els.presenceLabel.textContent = '連線中…';
      els.popoverSyncBadge.textContent = '連線中';
    } else {
      els.statusLamp.classList.add('is-offline');
      els.presenceLabel.textContent = '重新連線中…';
      els.popoverSyncBadge.textContent = '離線重試';
    }

    // Overlapping avatar dots
    const visible = users.slice(0, 4);
    const extra = users.length - visible.length;
    els.presenceAvatars.innerHTML =
      visible
        .map((u) => {
          const initial = escapeHtml((u.name || '旅').slice(0, 1));
          return `<span class="avatar-dot" style="background:${escapeHtml(u.color)}" title="${escapeHtml(u.name)}">${initial}</span>`;
        })
        .join('') +
      (extra > 0 ? `<span class="avatar-dot avatar-extra">+${extra}</span>` : '');

    // Popover list
    els.presenceList.innerHTML = users
      .map((u) => {
        const isMe = u.clientId === identity.clientId;
        const editingDay = u.editingDayId && state.itinerary
          ? state.itinerary.days.find((d) => d.id === u.editingDayId)
          : null;
        return `
          <li class="presence-user-row">
            <div class="presence-user-left">
              <span class="presence-user-lamp"></span>
              <span class="avatar-dot" style="background:${escapeHtml(u.color)}; margin-left:0;">${escapeHtml((u.name || '旅').slice(0, 1))}</span>
              <span class="presence-user-name">${escapeHtml(u.name)}</span>
              ${isMe ? '<span class="presence-user-me">（你）</span>' : ''}
            </div>
            ${editingDay ? `<span class="presence-user-state">編輯 Day ${editingDay.dayNumber}</span>` : ''}
          </li>
        `;
      })
      .join('');

    if (document.activeElement !== els.nicknameInput) {
      els.nicknameInput.value = identity.name;
    }
  }

  function renderLiveEditorBadges() {
    if (!state.itinerary) return;
    const users = (state.presence.users || []).filter((u) => u.clientId !== identity.clientId && u.editingDayId);
    document.querySelectorAll('.day-card').forEach((card) => {
      const dayId = card.dataset.dayId;
      const box = card.querySelector('.card-live-editors');
      if (!box) return;
      const editors = users.filter((u) => u.editingDayId === dayId);
      box.innerHTML = editors
        .map(
          (u) => `
            <span class="live-editor-chip">
              <span class="live-editor-dot"></span>
              ${escapeHtml(u.name)} 正在編輯
            </span>
          `
        )
        .join('');
    });
  }

  function renderMembers() {
    if (!state.itinerary || !els.memberTags) return;
    const members = Array.isArray(state.itinerary.members) ? state.itinerary.members : [];

    const renderSwatches = (selectedColor) =>
      MEMBER_COLORS.map(
        (c) =>
          `<button type="button" class="member-color-dot ${c === selectedColor ? 'is-selected' : ''}" data-member-color="${c}" data-color="${c}" title="切換標籤色"></button>`
      ).join('');

    const chipsHtml = members
      .map((m) => {
        if (state.editingMemberId === m.id) {
          return `
            <span class="member-editor-inline" data-member-editor="${escapeHtml(m.id)}">
              <input
                type="text"
                class="member-editor-input"
                value="${escapeHtml(m.name)}"
                maxlength="20"
                placeholder="成員名稱"
                data-member-autofocus="true"
              />
              <span class="member-color-dots">${renderSwatches(state.editingMemberColor)}</span>
              <button type="button" class="member-ed-btn is-save" data-member-action="save">儲存</button>
              <button type="button" class="member-ed-btn is-del" data-member-action="delete" title="移除成員">刪除</button>
              <button type="button" class="member-ed-btn" data-member-action="cancel">取消</button>
            </span>
          `;
        }
        return `
          <button
            type="button"
            class="member-chip"
            data-color="${escapeHtml(m.color || 'ocean')}"
            data-member-action="edit"
            data-member-id="${escapeHtml(m.id)}"
            title="點擊編輯成員名稱或顏色"
          >
            <span class="member-chip-dot" aria-hidden="true"></span>
            <span>${escapeHtml(m.name)}</span>
          </button>
        `;
      })
      .join('');

    const addHtml =
      state.editingMemberId === '__new__'
        ? `
          <span class="member-editor-inline" data-member-editor="__new__">
            <input
              type="text"
              class="member-editor-input"
              value=""
              maxlength="20"
              placeholder="新成員名稱"
              data-member-autofocus="true"
            />
            <span class="member-color-dots">${renderSwatches(state.editingMemberColor)}</span>
            <button type="button" class="member-ed-btn is-save" data-member-action="save">加入</button>
            <button type="button" class="member-ed-btn" data-member-action="cancel">取消</button>
          </span>
        `
        : `<button type="button" class="member-add-btn" data-member-action="open-add" title="新增旅行成員">＋ 新增</button>`;

    els.memberTags.innerHTML = chipsHtml + addHtml;

    const input = els.memberTags.querySelector('[data-member-autofocus="true"]');
    if (input) {
      input.focus();
      input.select();
    }
  }

  function renderHeaderAndStats() {
    if (!state.itinerary) return;
    els.tripTitle.textContent = state.itinerary.title || '釜山6日親子慢遊';
    els.tripSubtitle.textContent = state.itinerary.subtitle || 'BUSAN TRIP';
    renderMembers();

    const days = state.itinerary.days || [];
    const allItems = days.flatMap((d) => d.items || []);
    const doneCount = allItems.filter((i) => i.done).length;

    els.statDays.textContent = pad2(days.length);
    els.statItems.textContent = pad2(allItems.length);
    els.statDone.textContent = pad2(doneCount);

    const by = state.itinerary.updatedBy ? `由 ${state.itinerary.updatedBy} 更新 · ` : '最後更新 · ';
    els.lastUpdatedText.textContent = `${by}${formatTimestamp(state.itinerary.updatedAt)}`;
    if (els.storageModeText) {
      els.storageModeText.textContent = state.storage === 'upstash' ? '☁️ 雲端永久保存' : '本機檔案模式';
    }
  }

  function renderFilters() {
    if (!state.itinerary) return;
    const days = state.itinerary.days || [];

    if (state.selectedDayId !== 'all' && !days.some((d) => d.id === state.selectedDayId)) {
      state.selectedDayId = 'all';
    }

    els.dayFilterPills.innerHTML = [
      `<button type="button" class="filter-pill ${state.selectedDayId === 'all' ? 'is-active' : ''}" data-day-filter="all">全部 ${days.length} 天</button>`,
      ...days.map(
        (d) =>
          `<button type="button" class="filter-pill ${state.selectedDayId === d.id ? 'is-active' : ''}" data-day-filter="${escapeHtml(d.id)}">Day ${d.dayNumber}</button>`
      )
    ].join('');

    els.categoryFilterPills.innerHTML = CATEGORIES.map(
      (c) =>
        `<button type="button" class="filter-pill ${state.selectedCategory === c.key ? 'is-active' : ''}" data-cat-filter="${c.key}">${c.label}</button>`
    ).join('');
  }

  function renderDaysGrid() {
    if (!state.itinerary) return;
    const days = state.itinerary.days || [];
    const visibleDays = state.selectedDayId === 'all'
      ? days
      : days.filter((d) => d.id === state.selectedDayId);

    const otherEditors = (state.presence.users || []).filter(
      (u) => u.clientId !== identity.clientId && u.editingDayId
    );

    els.daysGrid.innerHTML = visibleDays
      .map((day) => {
        const items = day.items || [];
        const filteredItems = state.selectedCategory === 'all'
          ? items
          : items.filter((i) => i.category === state.selectedCategory);

        const editors = otherEditors.filter((u) => u.editingDayId === day.id);

        const itemsHtml =
          filteredItems.length === 0
            ? `<li class="empty-day-hint">${
                items.length === 0 ? '這一天還沒有安排行程，點擊下方新增吧' : '此分類目前沒有行程'
              }</li>`
            : filteredItems
                .map((item) => {
                  const isEditing =
                    state.editingItem &&
                    state.editingItem.dayId === day.id &&
                    state.editingItem.itemId === item.id;

                  if (isEditing) {
                    return renderInlineItemEditor(day.id, item);
                  }

                  const catLabel = CATEGORY_MAP[item.category] || '景點';
                  return `
                    <li
                      class="trip-item ${item.done ? 'is-done' : ''}"
                      draggable="true"
                      data-day-id="${escapeHtml(day.id)}"
                      data-item-id="${escapeHtml(item.id)}"
                    >
                      <span class="drag-handle" title="拖曳調整順序或跨天移動">⋮⋮</span>
                      <button
                        type="button"
                        class="check-btn"
                        data-action="toggle-done"
                        aria-label="標記完成"
                        title="標記完成 / 已造訪"
                      >✓</button>
                      <div class="item-body" data-action="edit-item" title="點擊編輯行程">
                        <div class="item-meta-line">
                          <span class="cat-tag cat-${escapeHtml(item.category || 'spot')}">${escapeHtml(catLabel)}</span>
                          ${item.time ? `<span class="item-time">${escapeHtml(item.time)}</span>` : ''}
                        </div>
                        <div class="item-text">${escapeHtml(item.text)}</div>
                        ${item.note ? `<div class="item-note">${escapeHtml(item.note)}</div>` : ''}
                      </div>
                      <div class="item-actions">
                        <button type="button" class="item-act-btn" data-action="move-up" title="上移">↑</button>
                        <button type="button" class="item-act-btn" data-action="move-down" title="下移">↓</button>
                        <button type="button" class="item-act-btn" data-action="edit-item" title="編輯">✎</button>
                        <button type="button" class="item-act-btn is-delete" data-action="delete-item" title="刪除">✕</button>
                      </div>
                    </li>
                  `;
                })
                .join('');

        const composerHtml =
          state.addingInDayId === day.id
            ? renderInlineItemComposer(day.id)
            : `<button type="button" class="add-item-trigger" data-action="open-add" data-day-id="${escapeHtml(day.id)}">＋ 新增行程</button>`;

        return `
          <article class="day-card" data-day-id="${escapeHtml(day.id)}" data-accent="${escapeHtml(day.accent || 'ocean')}">
            <div class="day-card-header">
              <div class="day-card-top">
                <div class="day-badge-group">
                  <span class="day-num-badge">DAY ${pad2(day.dayNumber)}</span>
                  ${day.date ? `<span class="day-date-text">${escapeHtml(day.date)}</span>` : ''}
                </div>
                <div class="day-header-actions">
                  <button
                    type="button"
                    class="icon-btn"
                    data-action="edit-day"
                    data-day-id="${escapeHtml(day.id)}"
                    title="編輯此天標題、日期或配色"
                    aria-label="編輯此天"
                  >✎</button>
                </div>
              </div>
              <div class="day-title-row">
                <h2 class="day-title">${escapeHtml(day.title)}</h2>
                ${day.koreanTag ? `<span class="day-kr-tag">${escapeHtml(day.koreanTag)}</span>` : ''}
              </div>
              <div class="card-live-editors">
                ${editors
                  .map(
                    (u) => `
                      <span class="live-editor-chip">
                        <span class="live-editor-dot"></span>
                        ${escapeHtml(u.name)} 正在編輯
                      </span>
                    `
                  )
                  .join('')}
              </div>
            </div>

            <ul class="day-items" data-day-id="${escapeHtml(day.id)}">
              ${itemsHtml}
            </ul>

            <div class="day-card-footer">
              ${composerHtml}
            </div>
          </article>
        `;
      })
      .join('');

    // Auto-focus active inline input
    const activeInput = els.daysGrid.querySelector('[data-autofocus="true"]');
    if (activeInput) {
      activeInput.focus();
      if (activeInput.select) {
        const len = activeInput.value.length;
        activeInput.setSelectionRange(len, len);
      }
    }
  }

  function renderCategoryOptions(selected) {
    return CATEGORIES.filter((c) => c.key !== 'all')
      .map(
        (c) =>
          `<option value="${c.key}" ${c.key === selected ? 'selected' : ''}>${c.label}</option>`
      )
      .join('');
  }

  function renderInlineItemEditor(dayId, item) {
    return `
      <li class="item-editor" data-editor-mode="edit" data-day-id="${escapeHtml(dayId)}" data-item-id="${escapeHtml(item.id)}">
        <input
          type="text"
          name="text"
          value="${escapeHtml(item.text)}"
          placeholder="行程內容（例如：廣安里海景咖啡）"
          maxlength="240"
          data-autofocus="true"
        />
        <div class="editor-row">
          <input
            type="text"
            name="time"
            class="editor-time"
            value="${escapeHtml(item.time || '')}"
            placeholder="時間 14:30"
            maxlength="20"
          />
          <select name="category" class="editor-cat">
            ${renderCategoryOptions(item.category || 'spot')}
          </select>
        </div>
        <input
          type="text"
          name="note"
          value="${escapeHtml(item.note || '')}"
          placeholder="備註（選填：預約代號、交通方式、必點菜單）"
          maxlength="300"
        />
        <div class="editor-actions">
          <button type="button" class="btn-xs btn-xs-ghost" data-action="cancel-inline">取消</button>
          <button type="button" class="btn-xs btn-xs-primary" data-action="save-edit">儲存</button>
        </div>
      </li>
    `;
  }

  function renderInlineItemComposer(dayId) {
    return `
      <div class="item-editor" data-editor-mode="add" data-day-id="${escapeHtml(dayId)}">
        <input
          type="text"
          name="text"
          placeholder="輸入新行程（按 Enter 即可加入）"
          maxlength="240"
          data-autofocus="true"
        />
        <div class="editor-row">
          <input
            type="text"
            name="time"
            class="editor-time"
            placeholder="時間（選填）"
            maxlength="20"
          />
          <select name="category" class="editor-cat">
            ${renderCategoryOptions('spot')}
          </select>
        </div>
        <input
          type="text"
          name="note"
          placeholder="備註（選填）"
          maxlength="300"
        />
        <div class="editor-actions">
          <button type="button" class="btn-xs btn-xs-ghost" data-action="cancel-inline">取消</button>
          <button type="button" class="btn-xs btn-xs-primary" data-action="save-add">加入行程</button>
        </div>
      </div>
    `;
  }

  function findDay(dayId) {
    return state.itinerary?.days?.find((d) => d.id === dayId);
  }

  function setEditingPresence(dayId) {
    reportPresence({ editingDayId: dayId || null });
  }

  function commitInlineEditor(editorEl) {
    const mode = editorEl.dataset.editorMode;
    const dayId = editorEl.dataset.dayId;
    const day = findDay(dayId);
    if (!day) return;

    const text = editorEl.querySelector('input[name="text"]').value.trim();
    const time = editorEl.querySelector('input[name="time"]').value.trim();
    const category = editorEl.querySelector('select[name="category"]').value;
    const note = editorEl.querySelector('input[name="note"]').value.trim();

    if (!text) {
      showToast('請輸入行程名稱');
      editorEl.querySelector('input[name="text"]').focus();
      return;
    }

    if (mode === 'add') {
      day.items.push({
        id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        text,
        time,
        category,
        note,
        done: false
      });
      state.addingInDayId = null;
      setEditingPresence(null);
      persistItinerary('已新增行程並同步');
    } else if (mode === 'edit') {
      const itemId = editorEl.dataset.itemId;
      const item = day.items.find((i) => i.id === itemId);
      if (item) {
        item.text = text;
        item.time = time;
        item.category = category;
        item.note = note;
      }
      state.editingItem = null;
      setEditingPresence(null);
      persistItinerary('已更新行程並同步');
    }
  }

  // Event Delegation for Day Grid
  els.daysGrid.addEventListener('click', (evt) => {
    const target = evt.target.closest('[data-action]');
    if (!target) return;

    const action = target.dataset.action;

    if (action === 'open-add') {
      state.editingItem = null;
      state.addingInDayId = target.dataset.dayId;
      setEditingPresence(target.dataset.dayId);
      renderDaysGrid();
      return;
    }

    if (action === 'cancel-inline') {
      state.editingItem = null;
      state.addingInDayId = null;
      setEditingPresence(null);
      renderDaysGrid();
      return;
    }

    if (action === 'save-add' || action === 'save-edit') {
      const editorEl = target.closest('.item-editor');
      if (editorEl) commitInlineEditor(editorEl);
      return;
    }

    if (action === 'edit-day') {
      openDayModal(target.dataset.dayId);
      return;
    }

    const itemEl = target.closest('.trip-item');
    if (!itemEl) return;
    const dayId = itemEl.dataset.dayId;
    const itemId = itemEl.dataset.itemId;
    const day = findDay(dayId);
    if (!day) return;
    const idx = day.items.findIndex((i) => i.id === itemId);
    if (idx === -1) return;

    if (action === 'toggle-done') {
      day.items[idx].done = !day.items[idx].done;
      persistItinerary();
    } else if (action === 'edit-item') {
      state.addingInDayId = null;
      state.editingItem = { dayId, itemId };
      setEditingPresence(dayId);
      renderDaysGrid();
    } else if (action === 'delete-item') {
      const targetItem = day.items[idx];
      openConfirmDialog({
        title: '確定刪除此行程？',
        message: `即將刪除「${targetItem.text}」，確定要移除嗎？`,
        confirmLabel: '確定刪除',
        onConfirm: () => {
          const currentDay = findDay(dayId);
          if (!currentDay) return;
          const currentIdx = currentDay.items.findIndex((i) => i.id === itemId);
          if (currentIdx === -1) return;
          currentDay.items.splice(currentIdx, 1);
          persistItinerary('已刪除行程');
        }
      });
    } else if (action === 'move-up' && idx > 0) {
      [day.items[idx - 1], day.items[idx]] = [day.items[idx], day.items[idx - 1]];
      persistItinerary('已調整順序');
    } else if (action === 'move-down' && idx < day.items.length - 1) {
      [day.items[idx + 1], day.items[idx]] = [day.items[idx], day.items[idx + 1]];
      persistItinerary('已調整順序');
    }
  });

  // Keyboard shortcuts inside inline editors (Enter to save, Esc to cancel)
  els.daysGrid.addEventListener('keydown', (evt) => {
    const editorEl = evt.target.closest('.item-editor');
    if (!editorEl) return;
    if (evt.key === 'Enter' && !evt.isComposing) {
      evt.preventDefault();
      commitInlineEditor(editorEl);
    } else if (evt.key === 'Escape') {
      evt.preventDefault();
      state.editingItem = null;
      state.addingInDayId = null;
      setEditingPresence(null);
      renderDaysGrid();
    }
  });

  // Drag & Drop Reordering (within same day or across different days)
  els.daysGrid.addEventListener('dragstart', (evt) => {
    const itemEl = evt.target.closest('.trip-item');
    if (!itemEl) return;
    state.dragPayload = {
      fromDayId: itemEl.dataset.dayId,
      itemId: itemEl.dataset.itemId
    };
    itemEl.classList.add('is-dragging');
    evt.dataTransfer.effectAllowed = 'move';
    evt.dataTransfer.setData('text/plain', itemEl.dataset.itemId);
  });

  els.daysGrid.addEventListener('dragend', () => {
    state.dragPayload = null;
    document.querySelectorAll('.is-dragging, .is-drag-over, .is-drop-target').forEach((el) => {
      el.classList.remove('is-dragging', 'is-drag-over', 'is-drop-target');
    });
  });

  els.daysGrid.addEventListener('dragover', (evt) => {
    if (!state.dragPayload) return;
    evt.preventDefault();
    evt.dataTransfer.dropEffect = 'move';

    const card = evt.target.closest('.day-card');
    document.querySelectorAll('.day-card.is-drop-target').forEach((c) => {
      if (c !== card) c.classList.remove('is-drop-target');
    });
    if (card) card.classList.add('is-drop-target');

    const overItem = evt.target.closest('.trip-item');
    document.querySelectorAll('.trip-item.is-drag-over').forEach((i) => {
      if (i !== overItem) i.classList.remove('is-drag-over');
    });
    if (overItem && overItem.dataset.itemId !== state.dragPayload.itemId) {
      overItem.classList.add('is-drag-over');
    }
  });

  els.daysGrid.addEventListener('drop', (evt) => {
    if (!state.dragPayload) return;
    evt.preventDefault();
    const { fromDayId, itemId } = state.dragPayload;
    const targetCard = evt.target.closest('.day-card');
    if (!targetCard) return;

    const toDayId = targetCard.dataset.dayId;
    const fromDay = findDay(fromDayId);
    const toDay = findDay(toDayId);
    if (!fromDay || !toDay) return;

    const fromIdx = fromDay.items.findIndex((i) => i.id === itemId);
    if (fromIdx === -1) return;

    const [movedItem] = fromDay.items.splice(fromIdx, 1);
    const overItem = evt.target.closest('.trip-item');

    if (overItem && overItem.dataset.itemId !== itemId) {
      const toIdx = toDay.items.findIndex((i) => i.id === overItem.dataset.itemId);
      if (toIdx !== -1) {
        toDay.items.splice(toIdx, 0, movedItem);
      } else {
        toDay.items.push(movedItem);
      }
    } else {
      toDay.items.push(movedItem);
    }

    state.dragPayload = null;
    persistItinerary(fromDayId === toDayId ? '已重新排序' : `已移動至 Day ${toDay.dayNumber}`);
  });

  // Filters
  els.dayFilterPills.addEventListener('click', (evt) => {
    const btn = evt.target.closest('[data-day-filter]');
    if (!btn) return;
    state.selectedDayId = btn.dataset.dayFilter;
    renderFilters();
    renderDaysGrid();
  });

  els.categoryFilterPills.addEventListener('click', (evt) => {
    const btn = evt.target.closest('[data-cat-filter]');
    if (!btn) return;
    state.selectedCategory = btn.dataset.catFilter;
    renderFilters();
    renderDaysGrid();
  });

  // Presence Popover Toggle
  els.presenceBtn.addEventListener('click', (evt) => {
    evt.stopPropagation();
    const willOpen = els.presencePopover.hidden;
    els.presencePopover.hidden = !willOpen;
    els.presenceBtn.setAttribute('aria-expanded', String(willOpen));
  });

  document.addEventListener('click', (evt) => {
    if (!els.presencePopover.hidden && !evt.target.closest('.presence-wrap')) {
      els.presencePopover.hidden = true;
      els.presenceBtn.setAttribute('aria-expanded', 'false');
    }
  });

  els.nicknameForm.addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const nextName = els.nicknameInput.value.trim();
    if (!nextName) return;
    identity.name = nextName.slice(0, 20);
    saveIdentity();
    await reportPresence({ name: identity.name });
    showToast(`暱稱已更新為「${identity.name}」`);
  });

  // Inline Edit Trip Title & Subtitle
  function attachInlineHeroEdit(el, field, inputClass) {
    el.addEventListener('click', () => {
      if (!state.itinerary || el.querySelector('input')) return;
      const current = state.itinerary[field] || '';
      const input = document.createElement('input');
      input.type = 'text';
      input.value = current;
      input.className = inputClass;
      input.maxLength = 80;

      const finish = (commit) => {
        const val = input.value.trim();
        if (commit && val && val !== current) {
          state.itinerary[field] = val;
          persistItinerary('已更新旅程資訊');
        } else {
          renderHeaderAndStats();
        }
      };

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) finish(true);
        if (e.key === 'Escape') finish(false);
      });
      input.addEventListener('blur', () => finish(true));

      el.textContent = '';
      el.appendChild(input);
      input.focus();
      input.select();
    });
  }

  attachInlineHeroEdit(els.tripTitle, 'title', 'inline-title-input');
  attachInlineHeroEdit(els.tripSubtitle, 'subtitle', 'inline-subtitle-input');

  // Editable Travel Member Color Chips
  function commitMemberEditor(editorEl) {
    if (!state.itinerary) return;
    if (!Array.isArray(state.itinerary.members)) state.itinerary.members = [];
    const targetId = editorEl.dataset.memberEditor;
    const input = editorEl.querySelector('.member-editor-input');
    const name = input ? input.value.trim() : '';
    const color = state.editingMemberColor || 'ocean';

    if (!name) {
      showToast('請輸入成員名稱');
      if (input) input.focus();
      return;
    }

    if (targetId === '__new__') {
      state.itinerary.members.push({
        id: `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name,
        color
      });
      state.editingMemberId = null;
      persistItinerary(`已加入成員「${name}」`);
    } else {
      const member = state.itinerary.members.find((m) => m.id === targetId);
      if (member) {
        member.name = name;
        member.color = color;
      }
      state.editingMemberId = null;
      persistItinerary('已更新旅行成員');
    }
  }

  if (els.memberTags) {
    els.memberTags.addEventListener('click', (evt) => {
      const colorBtn = evt.target.closest('[data-member-color]');
      if (colorBtn) {
        state.editingMemberColor = colorBtn.dataset.memberColor;
        const editorEl = colorBtn.closest('.member-editor-inline');
        if (editorEl) {
          editorEl.querySelectorAll('[data-member-color]').forEach((b) => {
            b.classList.toggle('is-selected', b.dataset.memberColor === state.editingMemberColor);
          });
          editorEl.querySelector('.member-editor-input')?.focus();
        }
        return;
      }

      const actionBtn = evt.target.closest('[data-member-action]');
      if (!actionBtn || !state.itinerary) return;
      const action = actionBtn.dataset.memberAction;
      const members = Array.isArray(state.itinerary.members) ? state.itinerary.members : [];

      if (action === 'open-add') {
        state.editingMemberId = '__new__';
        state.editingMemberColor = MEMBER_COLORS[members.length % MEMBER_COLORS.length];
        renderMembers();
      } else if (action === 'edit') {
        const id = actionBtn.dataset.memberId;
        const member = members.find((m) => m.id === id);
        if (!member) return;
        state.editingMemberId = member.id;
        state.editingMemberColor = member.color || 'ocean';
        renderMembers();
      } else if (action === 'cancel') {
        state.editingMemberId = null;
        renderMembers();
      } else if (action === 'save') {
        const editorEl = actionBtn.closest('.member-editor-inline');
        if (editorEl) commitMemberEditor(editorEl);
      } else if (action === 'delete') {
        const editorEl = actionBtn.closest('.member-editor-inline');
        const targetId = editorEl?.dataset.memberEditor;
        if (targetId && targetId !== '__new__') {
          const member = members.find((m) => m.id === targetId);
          openConfirmDialog({
            title: '確定移除旅行成員？',
            message: `即將從旅行成員移除「${member ? member.name : ''}」，確定要繼續嗎？`,
            confirmLabel: '確定移除',
            onConfirm: () => {
              const latestMembers = Array.isArray(state.itinerary?.members) ? state.itinerary.members : [];
              state.itinerary.members = latestMembers.filter((m) => m.id !== targetId);
              state.editingMemberId = null;
              persistItinerary('已移除旅行成員');
            }
          });
        }
      }
    });

    els.memberTags.addEventListener('keydown', (evt) => {
      const editorEl = evt.target.closest('.member-editor-inline');
      if (!editorEl) return;
      if (evt.key === 'Enter' && !evt.isComposing) {
        evt.preventDefault();
        commitMemberEditor(editorEl);
      } else if (evt.key === 'Escape') {
        evt.preventDefault();
        state.editingMemberId = null;
        renderMembers();
      }
    });
  }

  // Day Card Modal (Add / Edit Day)
  function selectModalAccent(accent) {
    state.modalAccent = accent;
    els.accentPicker.querySelectorAll('.accent-swatch').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.accent === accent);
    });
  }

  function openDayModal(dayId = null) {
    if (dayId) {
      const day = findDay(dayId);
      if (!day) return;
      els.dayModalTitle.textContent = `編輯 Day ${day.dayNumber}`;
      els.dayModalId.value = day.id;
      els.dayTitleInput.value = day.title || '';
      els.dayDateInput.value = day.date || '';
      els.dayKoreanInput.value = day.koreanTag || '';
      selectModalAccent(day.accent || 'ocean');
      els.deleteDayFromModal.hidden = state.itinerary.days.length <= 1;
      setEditingPresence(day.id);
    } else {
      const nextNum = (state.itinerary?.days?.length || 0) + 1;
      const accents = ['ocean', 'sky', 'terracotta', 'sage', 'lavender', 'sand'];
      els.dayModalTitle.textContent = `新增 Day ${nextNum}`;
      els.dayModalId.value = '';
      els.dayTitleInput.value = '';
      els.dayDateInput.value = '';
      els.dayKoreanInput.value = '부산 여행';
      selectModalAccent(accents[(nextNum - 1) % accents.length]);
      els.deleteDayFromModal.hidden = true;
    }

    els.dayModal.hidden = false;
    setTimeout(() => els.dayTitleInput.focus(), 40);
  }

  function closeDayModal() {
    els.dayModal.hidden = true;
    setEditingPresence(null);
  }

  els.accentPicker.addEventListener('click', (evt) => {
    const swatch = evt.target.closest('.accent-swatch');
    if (swatch) selectModalAccent(swatch.dataset.accent);
  });

  els.addDayBtn.addEventListener('click', () => openDayModal(null));
  els.closeDayModal.addEventListener('click', closeDayModal);
  els.cancelDayModal.addEventListener('click', closeDayModal);
  els.dayModal.addEventListener('click', (evt) => {
    if (evt.target === els.dayModal) closeDayModal();
  });

  els.dayModalForm.addEventListener('submit', (evt) => {
    evt.preventDefault();
    const id = els.dayModalId.value;
    const title = els.dayTitleInput.value.trim();
    const date = els.dayDateInput.value.trim();
    const koreanTag = els.dayKoreanInput.value.trim();
    if (!title) return;

    if (id) {
      const day = findDay(id);
      if (day) {
        day.title = title;
        day.date = date;
        day.koreanTag = koreanTag;
        day.accent = state.modalAccent;
      }
      closeDayModal();
      persistItinerary('已更新天數卡片');
    } else {
      const nextNum = state.itinerary.days.length + 1;
      state.itinerary.days.push({
        id: `day-${Date.now().toString(36)}`,
        dayNumber: nextNum,
        date,
        title,
        koreanTag,
        accent: state.modalAccent,
        items: []
      });
      state.selectedDayId = 'all';
      closeDayModal();
      persistItinerary(`已新增 Day ${nextNum}`);
    }
  });

  els.deleteDayFromModal.addEventListener('click', () => {
    const id = els.dayModalId.value;
    if (!id || state.itinerary.days.length <= 1) return;
    const day = findDay(id);
    if (!day) return;
    const itemCount = Array.isArray(day.items) ? day.items.length : 0;
    openConfirmDialog({
      title: `確定刪除 Day ${day.dayNumber}？`,
      message: `即將刪除「Day ${day.dayNumber}｜${day.title}」${itemCount > 0 ? `及其中的 ${itemCount} 個行程` : ''}，刪除後將同步給所有旅伴。`,
      confirmLabel: '確定刪除',
      onConfirm: () => {
        state.itinerary.days = state.itinerary.days
          .filter((d) => d.id !== id)
          .map((d, idx) => ({ ...d, dayNumber: idx + 1 }));
        state.selectedDayId = 'all';
        closeDayModal();
        persistItinerary('已刪除天數卡片');
      }
    });
  });

  // Copy Itinerary as Clean Text (for LINE / Notes)
  els.copyTextBtn.addEventListener('click', async () => {
    if (!state.itinerary) return;
    const members = Array.isArray(state.itinerary.members) ? state.itinerary.members : [];
    const lines = [`${state.itinerary.title}（${state.itinerary.subtitle}）`];
    if (members.length > 0) {
      lines.push(`旅行成員：${members.map((m) => m.name).join('、')}`);
    }
    lines.push('');
    for (const day of state.itinerary.days) {
      lines.push(`Day ${day.dayNumber}｜${day.date ? `${day.date} ` : ''}${day.title}`);
      if (day.items.length === 0) {
        lines.push('- （尚無行程）');
      } else {
        for (const item of day.items) {
          const timePrefix = item.time ? `${item.time} ` : '';
          const noteSuffix = item.note ? `（${item.note}）` : '';
          lines.push(`- ${timePrefix}${item.text}${noteSuffix}`);
        }
      }
      lines.push('');
    }
    const text = lines.join('\n').trim();
    try {
      await navigator.clipboard.writeText(text);
      showToast('已複製文字行程，可直接貼到 LINE 分享！');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('已複製文字行程！');
    }
  });

  // Reusable Confirm Dialog (for item delete, day delete, member delete, and reset)
  function openConfirmDialog({ title, message, confirmLabel = '確定', onConfirm }) {
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.acceptConfirmBtn.textContent = confirmLabel;
    pendingConfirmAction = onConfirm;
    els.confirmModal.hidden = false;
    setTimeout(() => els.cancelConfirmBtn.focus(), 30);
  }

  const closeConfirm = () => {
    els.confirmModal.hidden = true;
    pendingConfirmAction = null;
  };
  els.closeConfirmModal.addEventListener('click', closeConfirm);
  els.cancelConfirmBtn.addEventListener('click', closeConfirm);
  els.confirmModal.addEventListener('click', (evt) => {
    if (evt.target === els.confirmModal) closeConfirm();
  });

  document.addEventListener('keydown', (evt) => {
    if (evt.key === 'Escape' && !els.confirmModal.hidden) {
      closeConfirm();
    }
  });

  els.acceptConfirmBtn.addEventListener('click', async () => {
    const action = pendingConfirmAction;
    closeConfirm();
    if (typeof action === 'function') {
      await action();
    }
  });

  // Reset to Default Itinerary
  els.resetBtn.addEventListener('click', () => {
    openConfirmDialog({
      title: '重設為預設行程？',
      message: '這會將所有卡片還原成原本的釜山 Day 1–Day 6 預設行程，並同步更新給所有在線旅伴。',
      confirmLabel: '確定重設',
      onConfirm: async () => {
        try {
          const res = await fetch('/api/itinerary/reset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ updatedBy: identity.name })
          });
          if (!res.ok) throw new Error('Reset failed');
          const data = await res.json();
          state.itinerary = data.itinerary;
          state.selectedDayId = 'all';
          state.selectedCategory = 'all';
          renderAll();
          showToast('已還原為釜山 6 日預設行程');
        } catch {
          showToast('重設失敗，請稍後再試');
        }
      }
    });
  });

  // Boot
  connectRealtime();
})();
