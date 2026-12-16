// ============================================================================
// PARAMIND OS v5.1.0 — mod_workshops_tasks.js
// الورش، الخزنة، مولّد الإعلانات، حقيبة ما بعد الورشة، مطابقة نحنُ، المهام، والاجتماعات
// ============================================================================

(function () {
  const { esc, isSafeHttpUrl, toast, api, state, flags, isDemo, copyText, parseExcelFile, exportExcelSheets } = window.PM;

  let wsSortOrder = 'DESC';
  let wsKindFilter = 'ALL';
  let wsTrackFilter = 'ALL';
  let wsStatusFilter = 'ALL';
  let wsSearch = '';
  let workshopsList = [];
  let modalSessions = [];

  // مطابقة نحنُ
  let recNahnoRows = [];
  let recActualRows = [];
  let recResult = null;

  // المهام والاجتماعات
  let tmTab = 'tasks'; // 'tasks' | 'meetings'
  let taskSort = 'ASC';
  let tasksWorkspace = null;
  let meetingsData = null;

  const KIND_AR = { REGULAR: 'ورشة عامة', INTERNAL_TRIAL: 'تجريبية للأعضاء', LEGACY_HISTORICAL: 'ورشة سابقة' };
  const ST_AR = { SCHEDULED: 'مجدولة', COMPLETED: 'منفّذة', CANCELLED: 'ملغاة', POSTPONED: 'مؤجلة' };

  function stBadge(st) {
    if (st === 'COMPLETED') return '<span class="badge b-ok">منفّذة</span>';
    if (st === 'CANCELLED') return '<span class="badge b-err">ملغاة</span>';
    if (st === 'POSTPONED') return '<span class="badge b-info">مؤجلة</span>';
    return '<span class="badge b-warn">مجدولة</span>';
  }

  // ---------------- 1. صفحة الورش وخزنة الحقائب ----------------
  PM.registerPage('workshops', {
    title: 'الورش وخزنة الحقائب',
    icon: '📅',
    render() {
      const f = flags();
      const tracks = state.constants.tracks || ['نفسي', 'صحي', 'تكنولوجيا', 'مهارات', 'لغات'];
      const filtered = workshopsList.filter((w) => {
        if (wsKindFilter !== 'ALL' && w.workshopKind !== wsKindFilter) return false;
        if (wsTrackFilter !== 'ALL' && w.track !== wsTrackFilter) return false;
        if (wsStatusFilter !== 'ALL' && w.status !== wsStatusFilter) return false;
        if (wsSearch) {
          const q = wsSearch.toLowerCase();
          return String(w.title || '').toLowerCase().includes(q) ||
                 String(w.wsId || '').toLowerCase().includes(q) ||
                 String(w.trainerName || '').toLowerCase().includes(q);
        }
        return true;
      });

      const canReconcile = !isDemo() && !f.isFrozen && (
        f.isFounder || f.isMeEvaluator || f.isTrainer ||
        (f.isLeader && state.currentUser.department === 'التنسيق والتيسير')
      );

      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">📅 منظومة الورش التدريبية والتجريبية وخزنة الحقائب</h2>
              <div class="muted">حجز مسبق بـ ${esc(state.settings.BOOKING_MIN_DAYS || '14')} يوماً مع حارس منع تعارض التوقيت (فاصل 60 دقيقة) وفصل التجريبي عن الفعلي.</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${f.canBookWorkshops ? `<button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.workshops.openWsModal('', 'REGULAR')">➕ حجز ورشة جديدة</button>` : ''}
              ${f.canAddLegacyWorkshops ? `<button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.workshops.openWsModal('', 'LEGACY_HISTORICAL')">🕰️ إضافة ورشة سابقة</button>` : ''}
              ${canReconcile ? `<button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.workshops.openNahnoReconcileModal()">🔗 مطابقة كشوف «نحنُ»</button>` : ''}
            </div>
          </div>

          <div class="grid-4" style="margin-bottom:12px;">
            <select onchange="PM.pages.workshops.setFilter('kind', this.value)">
              <option value="ALL" ${wsKindFilter === 'ALL' ? 'selected' : ''}>كل الأنواع (${workshopsList.length})</option>
              <option value="REGULAR" ${wsKindFilter === 'REGULAR' ? 'selected' : ''}>الورش العامة (REGULAR)</option>
              <option value="INTERNAL_TRIAL" ${wsKindFilter === 'INTERNAL_TRIAL' ? 'selected' : ''}>ورش تجريبية للأعضاء</option>
              <option value="LEGACY_HISTORICAL" ${wsKindFilter === 'LEGACY_HISTORICAL' ? 'selected' : ''}>الورش السابقة غير الموثقة</option>
            </select>
            <select onchange="PM.pages.workshops.setFilter('track', this.value)">
              <option value="ALL">كل المسارات الخمسة</option>
              ${tracks.map((t) => `<option value="${esc(t)}" ${wsTrackFilter === t ? 'selected' : ''}>مسار: ${esc(t)}</option>`).join('')}
            </select>
            <select onchange="PM.pages.workshops.setFilter('status', this.value)">
              <option value="ALL">كل الحالات</option>
              ${Object.keys(ST_AR).map((s) => `<option value="${s}" ${wsStatusFilter === s ? 'selected' : ''}>${ST_AR[s]}</option>`).join('')}
            </select>
            <div style="display:flex;gap:6px;">
              <input type="text" placeholder="🔍 بحث..." value="${esc(wsSearch)}" oninput="PM.pages.workshops.onSearch(this.value)" />
              <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.workshops.toggleSort()" title="عكس الترتيب">
                ${wsSortOrder === 'DESC' ? '⬇️ الأحدث' : '⬆️ الأقدم'}
              </button>
            </div>
          </div>

          <div class="table-wrap">
            <table>
              <thead><tr><th>الورشة والمسار</th><th>التاريخ والوقت</th><th>المدرب والطاقم</th><th>مؤشرات المنفّذة / نحنُ</th><th>الحالة</th><th>إجراءات</th></tr></thead>
              <tbody id="ws-tbody">${this.buildRowsHtml(filtered)}</tbody>
            </table>
          </div>
        </div>`;
    },
    buildRowsHtml(list) {
      if (!list.length) {
        return '<tr><td colspan="6" style="text-align:center;padding:24px;" class="muted">لا توجد ورش ضمن هذا التصنيف.</td></tr>';
      }
      const u = state.currentUser;
      const f = flags();

      return list.map((w) => {
        const isMine = String(w.trainerUid || '').toUpperCase() === u.uid || String(w.coTrainerUid || '').toUpperCase() === u.uid;
        const isStaff = isMine || String(w.facilitatorUid || '').toUpperCase() === u.uid || String(w.evaluatorUid || '').toUpperCase() === u.uid;
        const canEdit = f.isFounder || (f.canBookWorkshops && isMine);
        const canStats = !isDemo() && !f.isFrozen && (f.isFounder || f.isMeEvaluator || isStaff);
        const canActionPack = !isDemo() && !f.isFrozen && (f.isFounder || f.isLeader || f.isMeEvaluator || f.isTrainer);
        const isMulti = w.endDate && w.endDate !== w.wsDate;

        const statsHtml = w.status === 'COMPLETED' ? `
          <div style="font-size:11.5px;line-height:1.6;">
            <span class="badge b-gold">M&E: ${w.meAvg || 0}</span>
            <span class="badge b-info">الجمهور: ${w.audienceAvg || 0}</span><br>
            <span>الحضور: <b>${w.attendanceCount || 0}</b> • ساعات نحنُ: <b class="gold-text">${w.nahnoTotalHours || 0} س</b></span>
          </div>` : `<span class="muted" style="font-size:11.5px;">المدة: ${w.durationHours || 0} ساعة</span>`;

        const staffLines = [
          w.coTrainerName ? ('+ مساعد: ' + esc(w.coTrainerName)) : '',
          w.facilitatorName ? ('ميسّر: ' + esc(w.facilitatorName)) : '',
          w.evaluatorName ? ('مقيّم: ' + esc(w.evaluatorName)) : ''
        ].filter(Boolean).join('<br>');

        return `
          <tr>
            <td>
              <span class="mono gold-text" style="font-weight:800;">${esc(w.wsId)}</span>
              <span class="badge b-info">${esc(KIND_AR[w.workshopKind] || w.workshopKind)}</span><br>
              <b>${esc(w.title)}</b> <span class="badge b-gold">${esc(w.track)}</span>
              ${w.topics ? `<div class="muted" style="font-size:11px;margin-top:3px;max-width:290px;">${esc(w.topics)}</div>` : ''}
            </td>
            <td>
              <b>${esc(w.wsDate)}</b>${isMulti ? ` ← <b>${esc(w.endDate)}</b>` : ''}<br>
              <span class="muted" dir="ltr">${esc(w.startTime)} - ${esc(w.endTime)}</span>
            </td>
            <td>
              <b>${esc(w.trainerName || '—')}</b>
              ${staffLines ? `<div class="muted" style="font-size:11px;line-height:1.5;margin-top:2px;">${staffLines}</div>` : ''}
            </td>
            <td>${statsHtml}</td>
            <td>${stBadge(w.status)}</td>
            <td>
              <div style="display:flex;gap:4px;flex-wrap:wrap;">
                <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.workshops.openVaultModal('${esc(w.wsId)}')">🗄️ الخزنة</button>
                ${!isDemo() && !f.isFrozen ? `<button type="button" class="btn btn-emerald btn-sm" title="مولّد إعلان سريع" onclick="PM.pages.workshops.openPromoModal('${esc(w.wsId)}')">📢</button>` : ''}
                ${canActionPack ? `<button type="button" class="btn btn-info btn-sm" title="حقيبة ما بعد الورشة AI" onclick="PM.pages.workshops.openActionPackModal('${esc(w.wsId)}')">📦</button>` : ''}
                ${canStats ? `<button type="button" class="btn btn-blue btn-sm" title="تحديث المؤشرات" onclick="PM.pages.workshops.openMetricsModal('${esc(w.wsId)}')">📊</button>` : ''}
                ${canEdit ? `<button type="button" class="btn btn-gold btn-sm" title="تعديل الورشة" onclick="PM.pages.workshops.openWsModal('${esc(w.wsId)}')">✏️</button>` : ''}
                ${f.isFounder ? `<button type="button" class="btn btn-danger btn-sm" title="أرشفة" onclick="PM.pages.workshops.deleteWs('${esc(w.wsId)}')">🗑️</button>` : ''}
              </div>
            </td>
          </tr>`;
      }).join('');
    },
    async onMount() {
      await this.fetchList();
    },
    async fetchList() {
      try {
        const res = await api('listWorkshops', { sortOrder: wsSortOrder });
        workshopsList = res.workshops || [];
        const box = document.getElementById('page-container');
        if (state.activeTab === 'workshops' && box) box.innerHTML = this.render();
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    setFilter(k, v) {
      if (k === 'kind') wsKindFilter = v;
      if (k === 'track') wsTrackFilter = v;
      if (k === 'status') wsStatusFilter = v;
      PM.navigate('workshops');
    },
    onSearch(v) {
      wsSearch = v;
      const tb = document.getElementById('ws-tbody');
      if (tb) {
        const filtered = workshopsList.filter((w) =>
          (wsKindFilter === 'ALL' || w.workshopKind === wsKindFilter) &&
          (wsTrackFilter === 'ALL' || w.track === wsTrackFilter) &&
          (wsStatusFilter === 'ALL' || w.status === wsStatusFilter) &&
          (!wsSearch || String(w.title || '').toLowerCase().includes(wsSearch.toLowerCase()) ||
            String(w.wsId || '').toLowerCase().includes(wsSearch.toLowerCase()) ||
            String(w.trainerName || '').toLowerCase().includes(wsSearch.toLowerCase()))
        );
        tb.innerHTML = this.buildRowsHtml(filtered);
      }
    },
    toggleSort() {
      wsSortOrder = wsSortOrder === 'DESC' ? 'ASC' : 'DESC';
      this.fetchList();
    },
    openWsModal(wsId, defaultKind) {
      const f = flags();
      const w = wsId ? workshopsList.find((x) => x.wsId === wsId) : null;
      const kind = w ? w.workshopKind : (defaultKind || 'REGULAR');
      const tracks = state.constants.tracks || ['نفسي', 'صحي', 'تكنولوجيا', 'مهارات', 'لغات'];
      const trainers = state.lightUsers.filter((u) => u.isTrainer || u.role === 'TRAINER' || u.role === 'FOUNDER');
      const activeUsers = state.lightUsers;
      const canEditMeAvg = f.isFounder || f.isMeEvaluator;
      const lockTrainerPick = !f.isFounder;

      modalSessions = (w && Array.isArray(w.sessions) && w.sessions.length)
        ? w.sessions.map((s) => Object.assign({}, s))
        : [{ dayIndex: 1, date: w ? w.wsDate : '', startTime: w ? w.startTime : '19:00', endTime: w ? w.endTime : '21:00', title: '' }];

      const selectedAtt = w && Array.isArray(w.attendeeUids) ? w.attendeeUids : [];
      const mePool = activeUsers.filter((u) => u.role === 'ME_EVALUATOR' || u.role === 'ME_LEADER' || u.isMemberEvaluator);
      const coordPool = activeUsers.filter((u) => u.department === 'التنسيق والتيسير' || f.isFounder);

      PM.openModal(`
        <h3 class="card-title">${w ? '✏️ تعديل الورشة: ' + esc(w.wsId) : (kind === 'LEGACY_HISTORICAL' ? '🕰️ إضافة ورشة سابقة غير موثقة' : '➕ حجز ورشة تدريبية')}</h3>
        <form onsubmit="PM.pages.workshops.saveWs(event)">
          <input type="hidden" id="wm-wsid" value="${esc(w ? w.wsId : '')}" />
          <div class="grid-3">
            <div class="field"><label>عنوان الورشة *</label><input type="text" id="wm-title" required value="${esc(w ? w.title : '')}" /></div>
            <div class="field"><label>المسار (من الـ 5) *</label>
              <select id="wm-track">${tracks.map((t) => `<option value="${esc(t)}" ${w && w.track === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
            </div>
            <div class="field"><label>نوع الورشة *</label>
              <select id="wm-kind" onchange="PM.pages.workshops.onKindChange(this.value)">
                <option value="REGULAR" ${kind === 'REGULAR' ? 'selected' : ''}>ورشة عامة فعلية</option>
                <option value="INTERNAL_TRIAL" ${kind === 'INTERNAL_TRIAL' ? 'selected' : ''}>ورشة تجريبية داخلية للأعضاء</option>
                <option value="LEGACY_HISTORICAL" ${kind === 'LEGACY_HISTORICAL' ? 'selected' : ''}>ورشة سابقة غير موثقة</option>
              </select>
            </div>
            <div class="field"><label>المدرب الأساسي *</label>
              <select id="wm-tr" required ${lockTrainerPick ? 'disabled' : ''}>
                <option value="">-- اختر المدرب --</option>
                ${trainers.map((t) => `<option value="${esc(t.uid)}" ${(w ? w.trainerUid === t.uid : (!f.isFounder && t.uid === state.currentUser.uid)) ? 'selected' : ''}>${esc(t.fullName)} (${esc(t.empCode)})</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>مدرب مساعد داخلي (اختياري)</label>
              <select id="wm-co-uid">
                <option value="">-- بدون / أو اكتب خارجي --</option>
                ${activeUsers.map((u) => `<option value="${esc(u.uid)}" ${w && w.coTrainerUid === u.uid ? 'selected' : ''}>${esc(u.fullName)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>اسم مدرب مساعد خارجي</label><input type="text" id="wm-co-name" value="${esc(w && !w.coTrainerUid ? (w.coTrainerName || '') : '')}" placeholder="يُملأ إن كان خارجياً" /></div>
            <div class="field"><label>الميسّر الأساسي (اختياري)</label>
              <select id="wm-fac">
                <option value="">-- غير معيّن --</option>
                ${coordPool.map((u) => `<option value="${esc(u.uid)}" ${w && w.facilitatorUid === u.uid ? 'selected' : ''}>${esc(u.fullName)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>المقيّم الأساسي M&E (اختياري)</label>
              <select id="wm-evl">
                <option value="">-- غير معيّن --</option>
                ${mePool.map((u) => `<option value="${esc(u.uid)}" ${w && w.evaluatorUid === u.uid ? 'selected' : ''}>${esc(u.fullName)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>المكان / المنصة</label><input type="text" id="wm-loc" value="${esc(w ? w.location : 'أونلاين (Zoom / Google Meet)')}" /></div>
          </div>

          <div class="card" style="background:rgba(11,4,22,0.65);padding:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
              <strong style="color:var(--gold-light);font-size:13px;">📆 الأيام والأوقات (يدعم سلسلة متعددة الأيام)</strong>
              <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.workshops.addSessionDay()">➕ إضافة يوم آخر</button>
            </div>
            <div id="wm-sessions-box">${this.renderSessionsHtml()}</div>
          </div>

          <div class="grid-3">
            <div class="field"><label>وسم السياق</label><input type="text" id="wm-ctx" value="${esc(w ? w.contextTag : '')}" /></div>
            <div class="field"><label>الحالة</label>
              <select id="wm-status" ${!f.isFounder && !w && kind === 'REGULAR' ? 'disabled' : ''}>
                ${Object.keys(ST_AR).map((s) => `<option value="${s}" ${(w ? w.status === s : (kind === 'LEGACY_HISTORICAL' ? s === 'COMPLETED' : s === 'SCHEDULED')) ? 'selected' : ''}>${ST_AR[s]}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>رابط تسجيل الجلسة</label><input type="url" id="wm-rec" dir="ltr" value="${esc(w ? w.recordingUrl : '')}" /></div>
            <div class="field"><label>رابط قروب الواتساب</label><input type="url" id="wm-wa" dir="ltr" value="${esc(w ? w.whatsappLink : '')}" /></div>
            <div class="field"><label>رابط منصة «نحنُ»</label><input type="url" id="wm-nahno" dir="ltr" value="${esc(w ? w.nahnoLink : '')}" /></div>
            <div class="field"><label>ملاحظات</label><input type="text" id="wm-notes" value="${esc(w ? w.notes : '')}" /></div>
          </div>

          <div class="field"><label>المحاور</label><textarea id="wm-topics" rows="2">${esc(w ? w.topics : '')}</textarea></div>

          <div class="grid-3">
            <div class="field"><label>عدد الحضور</label><input type="number" id="wm-att" min="0" value="${w ? Number(w.attendanceCount || 0) : 0}" /></div>
            <div class="field"><label>تقييم الجمهور (/5)</label><input type="number" id="wm-audavg" step="0.01" min="0" max="5" value="${w ? Number(w.audienceAvg || 0) : 0}" /></div>
            <div class="field"><label>تقييم M&E (/5) ${!canEditMeAvg ? '(للقراءة فقط)' : ''}</label><input type="number" id="wm-meavg" step="0.01" min="0" max="5" value="${w ? Number(w.meAvg || 0) : 0}" ${!canEditMeAvg ? 'disabled' : ''} /></div>
          </div>

          <details style="background:rgba(11,4,22,0.55);border:1px solid var(--border-soft);border-radius:10px;padding:10px;margin-bottom:12px;">
            <summary style="cursor:pointer;font-weight:700;color:var(--gold-light);">👥 تحديد الأعضاء الحاضرين (يُحتسب كرصيد لهم في التجريبية والسابقة)</summary>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:6px;max-height:170px;overflow-y:auto;margin-top:8px;">
              ${activeUsers.map((u) => `
                <label style="display:flex;align-items:center;gap:6px;font-size:12px;">
                  <input type="checkbox" class="wm-att-chk" value="${esc(u.uid)}" ${selectedAtt.includes(u.uid) ? 'checked' : ''} />
                  <span>${esc(u.fullName)}</span>
                </label>`).join('')}
            </div>
          </details>

          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" id="btn-wm-save" class="btn btn-gold">💾 حفظ الورشة ومزامنة التقويم</button>
          </div>
        </form>
      `);
    },
    renderSessionsHtml() {
      return modalSessions.map((s, i) => `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:6px;margin-bottom:8px;align-items:center;">
          <input type="date" value="${esc(s.date)}" onchange="PM.pages.workshops.updSess(${i},'date',this.value)" required />
          <input type="time" value="${esc(s.startTime)}" onchange="PM.pages.workshops.updSess(${i},'startTime',this.value)" required />
          <input type="time" value="${esc(s.endTime)}" onchange="PM.pages.workshops.updSess(${i},'endTime',this.value)" required />
          <div style="display:flex;gap:4px;">
            <input type="text" value="${esc(s.title || '')}" placeholder="عنوان اليوم (اختياري)" onchange="PM.pages.workshops.updSess(${i},'title',this.value)" />
            ${modalSessions.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.workshops.remSess(${i})">✕</button>` : ''}
          </div>
        </div>`).join('');
    },
    addSessionDay() {
      const last = modalSessions[modalSessions.length - 1] || { date: '', startTime: '19:00', endTime: '21:00' };
      modalSessions.push({ dayIndex: modalSessions.length + 1, date: last.date, startTime: last.startTime, endTime: last.endTime, title: '' });
      document.getElementById('wm-sessions-box').innerHTML = this.renderSessionsHtml();
    },
    remSess(i) {
      modalSessions.splice(i, 1);
      document.getElementById('wm-sessions-box').innerHTML = this.renderSessionsHtml();
    },
    updSess(i, k, v) { if (modalSessions[i]) modalSessions[i][k] = v; },
    onKindChange(val) {
      const stEl = document.getElementById('wm-status');
      if (!stEl) return;
      if (val === 'LEGACY_HISTORICAL') {
        stEl.value = 'COMPLETED';
        stEl.disabled = false;
      } else if (!flags().isFounder && !document.getElementById('wm-wsid').value) {
        stEl.value = 'SCHEDULED';
        stEl.disabled = (val === 'REGULAR');
      }
    },
    async saveWs(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-wm-save');
      btn.disabled = true;
      const attUids = Array.from(document.querySelectorAll('.wm-att-chk:checked')).map((c) => c.value);
      const payload = {
        wsId: document.getElementById('wm-wsid').value.trim(),
        title: document.getElementById('wm-title').value.trim(),
        track: document.getElementById('wm-track').value,
        workshopKind: document.getElementById('wm-kind').value,
        trainerUid: document.getElementById('wm-tr').value,
        coTrainerUid: document.getElementById('wm-co-uid').value,
        coTrainerName: document.getElementById('wm-co-name').value.trim(),
        facilitatorUid: document.getElementById('wm-fac').value,
        evaluatorUid: document.getElementById('wm-evl').value,
        sessions: modalSessions,
        location: document.getElementById('wm-loc').value.trim(),
        contextTag: document.getElementById('wm-ctx').value.trim(),
        status: document.getElementById('wm-status').value,
        whatsappLink: document.getElementById('wm-wa').value.trim(),
        nahnoLink: document.getElementById('wm-nahno').value.trim(),
        recordingUrl: document.getElementById('wm-rec').value.trim(),
        topics: document.getElementById('wm-topics').value.trim(),
        attendanceCount: Number(document.getElementById('wm-att').value || 0),
        audienceAvg: Number(document.getElementById('wm-audavg').value || 0),
        attendeeUids: attUids,
        notes: document.getElementById('wm-notes').value.trim()
      };
      const meInp = document.getElementById('wm-meavg');
      if (meInp && !meInp.disabled) payload.meAvg = Number(meInp.value || 0);

      try {
        const res = await api('saveWorkshop', payload);
        PM.closeModal();
        toast(res.calendarWarning || 'تم حفظ الورشة بنجاح ✅', res.calendarWarning ? 'warn' : 'ok');
        await this.fetchList();
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
      }
    },
    async deleteWs(wsId) {
      if (!confirm('أرشفة/حذف الورشة ' + wsId + '؟')) return;
      try {
        await api('deleteWorkshop', { wsId });
        toast('تمت أرشفة الورشة.', 'info');
        this.fetchList();
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    async openVaultModal(wsId) {
      PM.openModal('<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>');
      try {
        const v = await api('getWorkshopVault', { wsId });
        PM.openModal(`
          <h3 class="card-title">🗄️ خزنة الحقائب والروابط: ${esc(v.title)} (${esc(v.wsId)})</h3>
          <div class="grid-2" style="margin:12px 0;">
            ${isSafeHttpUrl(v.driveFolderUrl) ? `<a href="${esc(v.driveFolderUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline">📁 مجلد الورشة على Drive</a>` : ''}
            ${isSafeHttpUrl(v.slidesUrl) ? `<a href="${esc(v.slidesUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-gold">📑 عرض الشرائح (Slides)</a>` : ''}
            ${isSafeHttpUrl(v.recordingUrl) ? `<a href="${esc(v.recordingUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-emerald">🎥 تسجيل الجلسة</a>` : ''}
            ${isSafeHttpUrl(v.nahnoLink) ? `<a href="${esc(v.nahnoLink)}" target="_blank" rel="noopener noreferrer" class="btn btn-blue">🔗 رابط منصة نحنُ</a>` : ''}
          </div>
          ${v.canEditVault && !isDemo() ? `
            <form onsubmit="PM.pages.workshops.saveVaultLinks(event,'${esc(v.wsId)}')" class="card" style="background:rgba(11,4,22,0.55);margin-bottom:12px;">
              <strong style="color:var(--gold-light);font-size:12.5px;">تحديث روابط الخزنة:</strong>
              <div class="grid-2" style="margin-top:8px;">
                <input type="url" id="vl-slides" dir="ltr" placeholder="رابط العرض التقديمي Slides/PDF" value="${esc(v.slidesUrl || '')}" />
                <input type="url" id="vl-rec" dir="ltr" placeholder="رابط تسجيل الجلسة" value="${esc(v.recordingUrl || '')}" />
              </div>
              <button type="submit" class="btn btn-gold btn-sm" style="margin-top:8px;">💾 حفظ الروابط</button>
            </form>
          ` : ''}
          <h4 style="margin:8px 0;color:var(--gold-light);">الملفات المؤرشفة (${v.assets.length}):</h4>
          ${v.assets.length ? `<ul style="padding-right:18px;font-size:13px;line-height:1.8;">${v.assets.map((a) => `
            <li>
              ${isSafeHttpUrl(a.fileUrl) ? `<a href="${esc(a.fileUrl)}" target="_blank" rel="noopener noreferrer" class="gold-text">${esc(a.title)}</a>` : `<b>${esc(a.title)}</b>`}
              <span class="badge b-info">${esc(a.category)}</span>
            </li>`).join('')}</ul>` : '<p class="muted">لا توجد ملفات إضافية مرفوعة في الخزنة بعد.</p>'}
          <div style="text-align:left;margin-top:10px;"><button type="button" class="btn btn-outline btn-sm" onclick="PM.closeModal()">إغلاق</button></div>
        `);
      } catch (e) {
        PM.closeModal();
        toast(e.message, 'err');
      }
    },
    async saveVaultLinks(e, wsId) {
      e.preventDefault();
      try {
        await api('updateWorkshopMetrics', {
          wsId,
          slidesUrl: document.getElementById('vl-slides').value.trim(),
          recordingUrl: document.getElementById('vl-rec').value.trim()
        });
        toast('تم تحديث روابط الخزنة ✅', 'ok');
        this.openVaultModal(wsId);
      } catch (err) {
        toast(err.message, 'err');
      }
    },
    async openPromoModal(wsId) {
      PM.openModal('<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>');
      try {
        const res = await api('generateWorkshopPromo', { wsId });
        const p = res.promos || {};
        this._lastPromo = p;
        PM.openModal(`
          <h3 class="card-title">📢 مولّد الإعلانات الجاهز للنسخ (${esc(res.wsId)})</h3>
          <div style="display:flex;flex-direction:column;gap:12px;margin-top:12px;">
            <div class="card" style="background:rgba(11,4,22,0.65);margin:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <b class="gold-text">💬 نص WhatsApp</b>
                <button type="button" class="btn btn-emerald btn-sm" onclick="PM.copyText(PM.pages.workshops._lastPromo.whatsapp,'تم نسخ إعلان واتساب ✅')">📋 نسخ</button>
              </div>
              <pre style="white-space:pre-wrap;font-size:12.5px;margin:0;line-height:1.7;">${esc(p.whatsapp || '')}</pre>
            </div>
            <div class="card" style="background:rgba(11,4,22,0.65);margin:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <b class="gold-text">📸 نص Instagram</b>
                <button type="button" class="btn btn-gold btn-sm" onclick="PM.copyText(PM.pages.workshops._lastPromo.instagram,'تم نسخ إعلان إنستغرام ✅')">📋 نسخ</button>
              </div>
              <pre style="white-space:pre-wrap;font-size:12.5px;margin:0;line-height:1.7;">${esc(p.instagram || '')}</pre>
            </div>
            <div class="card" style="background:rgba(11,4,22,0.65);margin:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <b class="gold-text">💼 نص LinkedIn</b>
                <button type="button" class="btn btn-blue btn-sm" onclick="PM.copyText(PM.pages.workshops._lastPromo.linkedin,'تم نسخ إعلان لينكدإن ✅')">📋 نسخ</button>
              </div>
              <pre style="white-space:pre-wrap;font-size:12.5px;margin:0;line-height:1.7;">${esc(p.linkedin || '')}</pre>
            </div>
          </div>
          <div style="text-align:left;margin-top:12px;"><button type="button" class="btn btn-outline btn-sm" onclick="PM.closeModal()">إغلاق</button></div>
        `);
      } catch (e) {
        PM.closeModal();
        toast(e.message, 'err');
      }
    },
    openActionPackModal(wsId) {
      const f = flags();
      const canGemini = f.isFounder || f.canReviewWorkshopEval;
      PM.openModal(`
        <h3 class="card-title">📦 توليد حقيبة ما بعد الورشة (Action Pack)</h3>
        <p class="muted">يستخلص ملخصاً عملياً مركزاً + 3 كتب/مصادر مرتبطة بالمسار + تحدي تطبيقي لـ 7 أيام.</p>
        <div style="display:flex;gap:12px;flex-wrap:wrap;margin:10px 0;">
          ${canGemini ? `<label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" id="ap-gem" /> <span>تعزيز الصياغة عبر Gemini AI</span></label>` : ''}
          <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" id="ap-save" checked /> <span>حفظ الحقيبة في الأرشيف الذكي تلقائياً</span></label>
        </div>
        <button type="button" id="btn-ap-go" class="btn btn-gold" onclick="PM.pages.workshops.runActionPack('${esc(wsId)}')">⚡ توليد الحقيبة الآن</button>
        <div id="ap-output" style="margin-top:12px;"></div>
      `);
    },
    async runActionPack(wsId) {
      const btn = document.getElementById('btn-ap-go');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ جارٍ التوليد...'; }
      try {
        const res = await api('generatePostWorkshopActionPack', {
          wsId,
          useGemini: Boolean(document.getElementById('ap-gem')?.checked),
          saveToArchive: Boolean(document.getElementById('ap-save')?.checked)
        });
        this._lastActionPack = res.formattedText || '';
        document.getElementById('ap-output').innerHTML = `
          <div class="card" style="background:rgba(11,4,22,0.7);border-color:var(--ok);margin:0;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <b style="color:#6ee7b7;">✅ جاهز للنشر في قروب المشاركين</b>
              <button type="button" class="btn btn-emerald btn-sm" onclick="PM.copyText(PM.pages.workshops._lastActionPack,'تم نسخ الحقيبة ✅')">📋 نسخ النص</button>
            </div>
            <pre style="white-space:pre-wrap;font-size:12.5px;margin:0;line-height:1.75;">${esc(res.formattedText || '')}</pre>
          </div>`;
        toast('تم توليد الحقيبة بنجاح ✅', 'ok');
      } catch (e) {
        toast(e.message, 'err');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '⚡ توليد الحقيبة الآن'; }
      }
    },
    openMetricsModal(wsId) {
      const f = flags();
      const w = workshopsList.find((x) => x.wsId === wsId);
      if (!w) return;
      const canEditMeAvg = f.isFounder || f.isMeEvaluator;
      PM.openModal(`
        <h3 class="card-title">📊 تحديث حالة ومؤشرات: ${esc(w.title)}</h3>
        <form onsubmit="PM.pages.workshops.saveMetrics(event,'${esc(wsId)}')">
          <div class="grid-2">
            <div class="field"><label>الحالة</label><select id="mt-st">${Object.keys(ST_AR).map((s) => `<option value="${s}" ${w.status === s ? 'selected' : ''}>${ST_AR[s]}</option>`).join('')}</select></div>
            <div class="field"><label>عدد الحضور الفعلي</label><input type="number" id="mt-att" min="0" value="${Number(w.attendanceCount || 0)}" /></div>
            <div class="field"><label>تقييم الجمهور (/5)</label><input type="number" id="mt-aud" step="0.01" min="0" max="5" value="${Number(w.audienceAvg || 0)}" /></div>
            <div class="field"><label>تقييم M&E (/5) ${!canEditMeAvg ? '(مغلق)' : ''}</label><input type="number" id="mt-me" step="0.01" min="0" max="5" value="${Number(w.meAvg || 0)}" ${!canEditMeAvg ? 'disabled' : ''} /></div>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-gold">💾 اعتماد وتحديث</button>
          </div>
        </form>
      `);
    },
    async saveMetrics(e, wsId) {
      e.preventDefault();
      const payload = {
        wsId,
        status: document.getElementById('mt-st').value,
        attendanceCount: Number(document.getElementById('mt-att').value || 0),
        audienceAvg: Number(document.getElementById('mt-aud').value || 0)
      };
      const meInp = document.getElementById('mt-me');
      if (meInp && !meInp.disabled) payload.meAvg = Number(meInp.value || 0);
      try {
        await api('updateWorkshopMetrics', payload);
        PM.closeModal();
        toast('تم تحديث المؤشرات ✅', 'ok');
        this.fetchList();
      } catch (err) {
        toast(err.message, 'err');
      }
    },
    openNahnoReconcileModal() {
      recResult = null;
      recNahnoRows = [];
      recActualRows = [];
      const f = flags();
      const uid = state.currentUser.uid;
      const isGlobalRec = f.isFounder || f.isMeEvaluator || (f.isLeader && state.currentUser.department === 'التنسيق والتيسير');
      const eligibleWs = isGlobalRec
        ? workshopsList
        : workshopsList.filter((w) => [w.trainerUid, w.coTrainerUid, w.facilitatorUid, w.evaluatorUid].map((x) => String(x || '').toUpperCase()).includes(uid));

      PM.openModal(`
        <h3 class="card-title">🔗 مطابقة كشوف منصة «نحنُ» مع الحضور الفعلي</h3>
        <div class="field"><label>اختر الورشة *</label>
          <select id="rec-ws">${eligibleWs.map((w) => `<option value="${esc(w.wsId)}">${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}</select>
        </div>
        <div class="grid-2">
          <div class="field"><label>1) ملف المسجلين على منصة «نحنُ» (Excel/CSV)</label><input type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onchange="PM.pages.workshops.loadRecFile(event,'nahno')" /><div id="rec-nh-cnt" class="muted"></div></div>
          <div class="field"><label>2) ملف الحضور الفعلي للورشة (Excel/CSV)</label><input type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onchange="PM.pages.workshops.loadRecFile(event,'actual')" /><div id="rec-ac-cnt" class="muted"></div></div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;"><input type="checkbox" id="rec-persist" checked /> <span>حفظ النتيجة وتحديث ساعات الورشة في قاعدة البيانات</span></label>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إغلاق</button>
          <button type="button" class="btn btn-gold" onclick="PM.pages.workshops.runReconcile()">⚡ مطابقة وحساب الساعات الآن</button>
        </div>
        <div id="rec-output" style="margin-top:14px;"></div>
      `);
    },
    loadRecFile(evt, target) {
      const f = evt.target.files[0];
      if (!f) return;
      parseExcelFile(f, (err, rows) => {
        if (err) { toast(err.message, 'err'); return; }
        const mapped = (rows || []).map((r) => {
          const ks = Object.keys(r);
          const pick = (hints) => {
            const k = ks.find((x) => hints.some((h) => x.toLowerCase().includes(h)));
            return k ? r[k] : '';
          };
          return {
            name: pick(['الاسم', 'name', 'مشترك']) || r[ks[0]],
            email: pick(['بريد', 'ايميل', 'email', 'mail']),
            phone: pick(['هاتف', 'جوال', 'phone', 'telephone'])
          };
        });
        if (target === 'nahno') {
          recNahnoRows = mapped;
          document.getElementById('rec-nh-cnt').textContent = 'تم قراءة ' + mapped.length + ' مسجل';
        } else {
          recActualRows = mapped;
          document.getElementById('rec-ac-cnt').textContent = 'تم قراءة ' + mapped.length + ' حاضر';
        }
      });
    },
    async runReconcile() {
      const wsId = document.getElementById('rec-ws')?.value;
      if (!wsId) { toast('لا توجد ورشة محددة.', 'warn'); return; }
      if (!recNahnoRows.length && !recActualRows.length) { toast('ارفع ملفاً واحداً على الأقل.', 'warn'); return; }
      try {
        recResult = await api('reconcileNahno', {
          wsId,
          nahnoList: recNahnoRows,
          actualList: recActualRows,
          persistToSheet: Boolean(document.getElementById('rec-persist').checked)
        });
        const s = recResult.summary;
        document.getElementById('rec-output').innerHTML = `
          <div class="grid-3" style="margin-bottom:10px;">
            <div class="kpi-box"><div><div class="kpi-lbl">حضر ومسجل في نحنُ</div><div class="kpi-num" style="color:#6ee7b7;">${s.attendedAndRegisteredCount}</div></div></div>
            <div class="kpi-box"><div><div class="kpi-lbl">مسجل وتغيّب</div><div class="kpi-num" style="color:#fca5a5;">${s.registeredButAbsentCount}</div></div></div>
            <div class="kpi-box"><div><div class="kpi-lbl">حضر بدون تسجيل (شهادات مشارك)</div><div class="kpi-num" style="color:#fcd34d;">${s.attendedUnregisteredCount}</div></div></div>
          </div>
          <div class="badge b-gold" style="padding:8px 12px;margin-bottom:10px;">⏱️ إجمالي ساعات التطوع المعتمدة على نحنُ: ${s.totalVolunteerHoursQualified} ساعة</div>
          <button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.workshops.exportReconcileExcel()">📥 تصدير كشوف المطابقة الكاملة (Excel)</button>
        `;
        toast('تمت المطابقة بنجاح ✅', 'ok');
        this.fetchList();
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    exportReconcileExcel() {
      if (!recResult) return;
      exportExcelSheets('Paramind_Nahno_Reconcile_' + recResult.wsId + '.xlsx', [
        { name: 'حضر ومسجل بنحنُ', rows: recResult.attendedAndRegistered },
        { name: 'مسجل وتغيّب', rows: recResult.registeredButAbsent },
        { name: 'حضر دون تسجيل', rows: recResult.attendedUnregistered }
      ]);
    }
  });

  // ---------------- 2. صفحة نظام تعيين المهام والاجتماعات ----------------
  PM.registerPage('tasks_meetings', {
    title: 'المهام والاجتماعات',
    icon: '📋',
    render() {
      return `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">📋 نظام تعيين المهام الهرمي وجدول الاجتماعات</h2>
            <div class="tabs-bar" style="margin:0;border:none;padding:0;">
              <button type="button" class="tab-btn ${tmTab === 'tasks' ? 'active' : ''}" onclick="PM.pages.tasks_meetings.setTab('tasks')">📋 نظام تعيين المهام</button>
              <button type="button" class="tab-btn ${tmTab === 'meetings' ? 'active' : ''}" onclick="PM.pages.tasks_meetings.setTab('meetings')">📅 الاجتماعات وتوثيق الحضور</button>
            </div>
          </div>
          <div id="tm-body">${tmTab === 'tasks' ? this.renderTasksBody() : this.renderMeetingsBody()}</div>
        </div>`;
    },
    async onMount() {
      if (tmTab === 'tasks') await this.loadTasks();
      else await this.loadMeetings();
    },
    setTab(t) { tmTab = t; PM.navigate('tasks_meetings'); },
    async loadTasks() {
      try {
        tasksWorkspace = await api('getTasksWorkspace', { sortOrder: taskSort });
        if (state.activeTab === 'tasks_meetings' && tmTab === 'tasks') {
          const b = document.getElementById('tm-body');
          if (b) b.innerHTML = this.renderTasksBody();
        }
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    async loadMeetings() {
      try {
        meetingsData = await api('getMeetings', {});
        if (state.activeTab === 'tasks_meetings' && tmTab === 'meetings') {
          const b = document.getElementById('tm-body');
          if (b) b.innerHTML = this.renderMeetingsBody();
        }
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    renderTasksBody() {
      if (!tasksWorkspace) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const w = tasksWorkspace;
      const canAct = !isDemo() && !flags().isFrozen;
      return `
        <div class="grid-2">
          <!-- مهامي الشخصية -->
          <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <div class="card-header">
              <h3 class="card-title">📝 مهامي الشخصية (${w.personalTasks.length})</h3>
              <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.tasks_meetings.toggleTaskSort()">${taskSort === 'ASC' ? '⬆️ الأقرب' : '⬇️ الأبعد'}</button>
            </div>
            ${canAct ? `
              <form onsubmit="PM.pages.tasks_meetings.addPersonal(event)" style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
                <input type="text" id="pt-title" required placeholder="أضف مهمة شخصية..." />
                <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;">
                  <input type="date" id="pt-date" value="${esc(state.serverDate)}" />
                  <input type="time" id="pt-time" value="18:00" />
                  <button type="submit" class="btn btn-gold">➕ إضافة</button>
                </div>
              </form>
            ` : ''}
            <div style="display:flex;flex-direction:column;gap:6px;max-height:300px;overflow-y:auto;">
              ${w.personalTasks.length ? w.personalTasks.map((t) => `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:10px;background:rgba(26,13,48,0.72);border:1px solid var(--border-soft);">
                  <label style="display:flex;align-items:center;gap:8px;margin:0;cursor:pointer;min-width:0;">
                    <input type="checkbox" ${t.status === 'COMPLETED' ? 'checked' : ''} ${!canAct ? 'disabled' : ''} onchange="PM.pages.tasks_meetings.togglePersonal('${esc(t.pTaskId)}')" />
                    <span style="${t.status === 'COMPLETED' ? 'text-decoration:line-through;opacity:0.6;' : ''}"><b>${esc(t.title)}</b> <span class="muted mono" style="font-size:11px;">(${esc(t.dueDate)} ${esc(t.dueTime)})</span></span>
                  </label>
                  ${canAct ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.tasks_meetings.delPersonal('${esc(t.pTaskId)}')">✕</button>` : ''}
                </div>`).join('') : '<p class="muted">لا توجد مهام شخصية بعد.</p>'}
            </div>
          </div>

          <!-- المهام الموكلة -->
          <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <div class="card-header"><h3 class="card-title">📌 المهام الموكلة لك (${w.myAssignedTasks.length})</h3></div>
            <div style="display:flex;flex-direction:column;gap:7px;max-height:340px;overflow-y:auto;">
              ${w.myAssignedTasks.length ? w.myAssignedTasks.map((t) => `
                <div style="padding:10px 12px;border-radius:10px;background:rgba(26,13,48,0.72);border:1px solid ${t.status === 'COMPLETED' ? 'var(--ok)' : 'var(--border-gold)'};">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <b>${esc(t.taskType)}</b>
                    <span class="badge ${t.status === 'COMPLETED' ? 'b-ok' : 'b-warn'}">${esc(t.status)}</span>
                  </div>
                  <div class="muted" style="font-size:11.5px;margin-top:3px;">من: <b>${esc(t.creatorName)}</b> • ${esc(t.wsTitle || t.sopRef)} • 📆 ${esc(t.dueDate)} ${esc(t.dueTime)}</div>
                  ${canAct && t.status === 'PENDING' ? `<button type="button" class="btn btn-emerald btn-sm" style="margin-top:7px;" onclick="PM.pages.tasks_meetings.setAssignedStatus('${esc(t.taskId)}','COMPLETED')">✓ إتمام</button>` : ''}
                </div>`).join('') : '<p class="muted">لا توجد مهام موكلة لك حالياً.</p>'}
            </div>
          </div>
        </div>

        ${w.canAssignTasks ? `
          <div class="card" style="margin-top:16px;border-color:var(--gold);">
            <div class="card-header">
              <h3 class="card-title">🛡️ لوحة القادة والمؤسسين: إسناد ومتابعة المهام</h3>
              <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.tasks_meetings.openAssignModal()">➕ إسناد مهمة جديدة</button>
            </div>
            <div class="table-wrap"><table><thead><tr><th>المكلّف</th><th>المهمة</th><th>المرجع</th><th>الموعد</th><th>المنشئ</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
              ${w.managedTasks.length ? w.managedTasks.map((t) => `
                <tr>
                  <td><b>${esc(t.assigneeName)}</b><br><span class="muted" style="font-size:11px;">${esc(t.department)}</span></td>
                  <td><b>${esc(t.taskType)}</b>${t.notes ? `<div class="muted" style="font-size:11px;">${esc(t.notes)}</div>` : ''}</td>
                  <td>${esc(t.wsTitle || t.sopRef)}</td>
                  <td dir="ltr">${esc(t.dueDate)} ${esc(t.dueTime)}</td>
                  <td>${esc(t.creatorName)}</td>
                  <td><span class="badge ${t.status === 'COMPLETED' ? 'b-ok' : (t.status === 'CANCELLED' ? 'b-err' : 'b-warn')}">${esc(t.status)}</span></td>
                  <td>
                    <div style="display:flex;gap:4px;">
                      ${t.status !== 'COMPLETED' ? `<button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.tasks_meetings.setAssignedStatus('${esc(t.taskId)}','COMPLETED')">✓</button>` : ''}
                      ${flags().isFounder || t.creatorUid === state.currentUser.uid ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.tasks_meetings.delAssigned('${esc(t.taskId)}')">🗑️</button>` : ''}
                    </div>
                  </td>
                </tr>`).join('') : '<tr><td colspan="7" style="text-align:center;padding:18px;" class="muted">لا توجد مهام مسندة في نطاقك.</td></tr>'}
            </tbody></table></div>
          </div>
        ` : ''}
      `;
    },
    toggleTaskSort() { taskSort = taskSort === 'ASC' ? 'DESC' : 'ASC'; this.loadTasks(); },
    async addPersonal(e) {
      e.preventDefault();
      try {
        await api('addPersonalTask', {
          title: document.getElementById('pt-title').value.trim(),
          dueDate: document.getElementById('pt-date').value,
          dueTime: document.getElementById('pt-time').value
        });
        toast('تمت إضافة مهمتك الشخصية ✅', 'ok');
        this.loadTasks();
      } catch (err) { toast(err.message, 'err'); }
    },
    async togglePersonal(pTaskId) {
      try { await api('togglePersonalTask', { pTaskId }); this.loadTasks(); } catch (e) { toast(e.message, 'err'); }
    },
    async delPersonal(pTaskId) {
      try { await api('deletePersonalTask', { pTaskId }); this.loadTasks(); } catch (e) { toast(e.message, 'err'); }
    },
    async setAssignedStatus(taskId, status) {
      try { await api('updateAssignedTask', { taskId, status }); toast('تم تحديث المهمة ✅', 'ok'); this.loadTasks(); } catch (e) { toast(e.message, 'err'); }
    },
    async delAssigned(taskId) {
      if (!confirm('حذف المهمة؟')) return;
      try { await api('updateAssignedTask', { taskId, deleteTask: true }); this.loadTasks(); } catch (e) { toast(e.message, 'err'); }
    },
    async openAssignModal() {
      if (!workshopsList.length) {
        try { const r = await api('listWorkshops', { sortOrder: 'DESC' }); workshopsList = r.workshops || []; } catch (e) {}
      }
      const pool = (tasksWorkspace && tasksWorkspace.assignableUsers) || [];
      PM.openModal(`
        <h3 class="card-title">➕ إسناد مهمة لعضو / نائب / زميل</h3>
        <form onsubmit="PM.pages.tasks_meetings.submitAssign(event)">
          <div class="grid-2">
            <div class="field"><label>المكلّف بالمهمة (النشطون فقط) *</label>
              <select id="as-uid" required><option value="">-- اختر --</option>${pool.map((u) => `<option value="${esc(u.uid)}">${esc(u.fullName)} (${esc(u.department)})</option>`).join('')}</select>
            </div>
            <div class="field"><label>ارتباط بورشة (اختياري)</label>
              <select id="as-ws"><option value="">-- مهمة SOP / عامة --</option>${workshopsList.map((w) => `<option value="${esc(w.wsId)}">${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}</select>
            </div>
            <div class="field"><label>مرجع SOP (اختياري)</label>
              <select id="as-sop"><option value="">-- بدون --</option><option value="SOP-01">SOP-01 الانضباط</option><option value="SOP-02">SOP-02 الورش</option><option value="SOP-03">SOP-03 الجودة والتقييم</option><option value="SOP-04">SOP-04 التصميم والشهادات</option></select>
            </div>
            <div class="field"><label>الأولوية</label>
              <select id="as-pri"><option value="NORMAL">عادية</option><option value="HIGH">مرتفعة</option><option value="URGENT">عاجلة</option></select>
            </div>
            <div class="field"><label>تاريخ الاستحقاق</label><input type="date" id="as-date" value="${esc(state.serverDate)}" required /></div>
            <div class="field"><label>الوقت</label><input type="time" id="as-time" value="20:00" required /></div>
          </div>
          <div class="field"><label>وصف المهمة المطلوبة *</label><input type="text" id="as-title" required placeholder="مثال: تجهيز قائمة أرقام ورشة..." /></div>
          <div class="field"><label>ملاحظات إضافية</label><input type="text" id="as-notes" /></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-gold">🚀 إسناد المهمة وإرسال تنبيه</button>
          </div>
        </form>
      `);
    },
    async submitAssign(e) {
      e.preventDefault();
      try {
        await api('assignTask', {
          assigneeUid: document.getElementById('as-uid').value,
          wsId: document.getElementById('as-ws').value,
          sopRef: document.getElementById('as-sop').value,
          priority: document.getElementById('as-pri').value,
          dueDate: document.getElementById('as-date').value,
          dueTime: document.getElementById('as-time').value,
          taskType: document.getElementById('as-title').value.trim(),
          notes: document.getElementById('as-notes').value.trim()
        });
        PM.closeModal();
        toast('تم إسناد المهمة وإرسال إشعار فوري للعضو ✅', 'ok');
        this.loadTasks();
      } catch (err) { toast(err.message, 'err'); }
    },

    // -------- تبويب الاجتماعات --------
    renderMeetingsBody() {
      if (!meetingsData) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const list = meetingsData.meetings || [];
      const f = flags();
      return `
        ${meetingsData.canManageMeetings ? `
          <div style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div class="muted"><b>قاعدة الحضور التلقائية:</b> الإجباري: الغائب <b>(-2 نقطة + تنبيه أخضر)</b> | الاختياري: الحاضر <b>(+2 نقطة)</b> والغائب دون خصم.</div>
            <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.tasks_meetings.openCreateMeeting()">➕ جدولة اجتماع جديد</button>
          </div>
        ` : ''}
        <div class="table-wrap"><table><thead><tr><th>الاجتماع والقسم</th><th>التاريخ والوقت</th><th>المنشئ</th><th>النوع</th><th>الحضور / الغياب</th><th>إجراءات</th></tr></thead><tbody>
          ${list.length ? list.map((m) => {
            const canDel = !isDemo() && !f.isFrozen && (
              meetingsData.isFounder ||
              (m.creatorUid === state.currentUser.uid && String(m.status || '').toUpperCase() !== 'COMPLETED')
            );
            return `
              <tr>
                <td><b>${esc(m.title)}</b><br><span class="badge b-info">${esc(m.department === 'ALL' ? 'عام لكل المبادرة' : m.department)}</span></td>
                <td dir="ltr"><b>${esc(m.meetingDate)}</b> • ${esc(m.meetingTime)}</td>
                <td>${esc(m.creatorName)}<br><span class="muted" style="font-size:11px;">${esc(m.creatorTypeAr)}</span></td>
                <td><span class="badge ${m.isMandatory ? 'b-err' : 'b-ok'}">${m.isMandatory ? '🔴 إجباري' : '🟢 اختياري'}</span></td>
                <td>حاضر: <b style="color:#6ee7b7;">${m.presentCount}</b> | غائب: <b style="color:#fca5a5;">${m.absentCount}</b></td>
                <td>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    ${m.canRecordThisMeeting ? `<button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.tasks_meetings.openRecordAttendance('${esc(m.meetingId)}')">📝 توثيق الحضور</button>` : ''}
                    ${canDel ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.tasks_meetings.deleteMtg('${esc(m.meetingId)}')">🗑️</button>` : ''}
                  </div>
                </td>
              </tr>`;
          }).join('') : '<tr><td colspan="6" style="text-align:center;padding:22px;" class="muted">لا توجد اجتماعات مسجلة.</td></tr>'}
        </tbody></table></div>
      `;
    },
    openCreateMeeting() {
      const f = flags();
      const depts = state.constants.departments || [];
      PM.openModal(`
        <h3 class="card-title">📅 جدولة اجتماع قادم</h3>
        <form onsubmit="PM.pages.tasks_meetings.submitMeeting(event)">
          <div class="field"><label>عنوان الاجتماع *</label><input type="text" id="mt-title" required /></div>
          <div class="grid-2">
            <div class="field"><label>التاريخ *</label><input type="date" id="mt-date" required value="${esc(state.serverDate)}" /></div>
            <div class="field"><label>الوقت *</label><input type="time" id="mt-time" required value="20:00" /></div>
            ${f.isFounder ? `
              <div class="field"><label>القسم المستهدف</label>
                <select id="mt-dept"><option value="ALL">عام لجميع المبادرة</option>${depts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select>
              </div>
            ` : ''}
            <div class="field"><label>نوع الاجتماع</label>
              <select id="mt-mand"><option value="true">🔴 إجباري (-2 نقطة + تنبيه أخضر للغائب)</option><option value="false">🟢 اختياري (+2 نقطة للحاضر)</option></select>
            </div>
          </div>
          <div class="field"><label>رابط الاجتماع أو الملاحظات</label><input type="text" id="mt-notes" /></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-gold">💾 إنشاء الاجتماع وإشعار المستهدفين</button>
          </div>
        </form>
      `);
    },
    async submitMeeting(e) {
      e.preventDefault();
      try {
        await api('createMeeting', {
          title: document.getElementById('mt-title').value.trim(),
          meetingDate: document.getElementById('mt-date').value,
          meetingTime: document.getElementById('mt-time').value,
          department: document.getElementById('mt-dept')?.value || state.currentUser.department,
          isMandatory: document.getElementById('mt-mand').value === 'true',
          notes: document.getElementById('mt-notes').value.trim()
        });
        PM.closeModal();
        toast('تمت جدولة الاجتماع وإشعار الأعضاء ✅', 'ok');
        this.loadMeetings();
      } catch (err) { toast(err.message, 'err'); }
    },
    openRecordAttendance(meetingId) {
      const m = (meetingsData.meetings || []).find((x) => x.meetingId === meetingId);
      if (!m) return;
      const f = flags();
      const prevMap = {};
      (m.attendanceRecords || []).forEach((r) => {
        prevMap[r.userUid] = r.attended === true || String(r.attended).toUpperCase() === 'TRUE';
      });

      const targetUsers = state.lightUsers.filter((u) => {
        if (u.role === 'FOUNDER') return false;
        if (m.department !== 'ALL' && u.department !== m.department) return false;
        if (!f.isFounder && f.isDeputy && (u.role === 'LEADER' || u.role === 'ME_LEADER')) return false;
        return true;
      });

      PM.openModal(`
        <h3 class="card-title">📝 توثيق حضور: ${esc(m.title)} (${m.isMandatory ? 'إجباري' : 'اختياري'})</h3>
        <form onsubmit="PM.pages.tasks_meetings.submitAttendance(event,'${esc(meetingId)}')">
          <div style="max-height:55dvh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;margin:10px 0;">
            ${targetUsers.map((u) => {
              const checked = prevMap[u.uid] === true;
              const isExempt = u.status === 'ON_LEAVE' || u.status === 'FROZEN';
              return `
                <label style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;border-radius:10px;background:rgba(11,4,22,0.55);border:1px solid var(--border-soft);cursor:pointer;">
                  <span><b>${esc(u.fullName)}</b> <span class="muted">(${esc(u.department)})</span> ${isExempt ? `<span class="badge b-warn">مستثنى: ${esc(u.status)}</span>` : ''}</span>
                  <input type="checkbox" class="att-rec-chk" data-uid="${esc(u.uid)}" ${checked ? 'checked' : ''} />
                </label>`;
            }).join('')}
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-gold">💾 اعتماد الحضور وتطبيق النقاط تلقائياً</button>
          </div>
        </form>
      `);
    },
    async submitAttendance(e, meetingId) {
      e.preventDefault();
      const records = Array.from(document.querySelectorAll('.att-rec-chk')).map((chk) => ({
        userUid: chk.getAttribute('data-uid'),
        attended: chk.checked
      }));
      try {
        await api('recordMeetingAttendance', { meetingId, records });
        PM.closeModal();
        toast('تم توثيق الحضور وتحديث النقاط/التنبيهات تلقائياً ✅', 'ok');
        this.loadMeetings();
      } catch (err) { toast(err.message, 'err'); }
    },
    async deleteMtg(meetingId) {
      if (!confirm('حذف الاجتماع من السجل؟')) return;
      try {
        await api('deleteMeeting', { meetingId });
        toast('تم حذف الاجتماع.', 'info');
        this.loadMeetings();
      } catch (e) { toast(e.message, 'err'); }
    }
  });
})();