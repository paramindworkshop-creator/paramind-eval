// ============================================================================
// PARAMIND OS v5.0.0 — mod_evals_360.js
// المهمة: تقييم الورش (23+4) + بطاقة 360° + التقييم الهرمي + محلل الشخصية
// ============================================================================

(function () {
  const { esc, toast, api, state, flags, isDemo } = window.PM;

  // ---------------- 1. استمارة تقييم الورش (23+4) ----------------
  let weSubTab = 'form'; // 'form' | 'list'
  let weWorkshops = [];
  let weQuestions = [];
  let weEvals = [];
  let weLoaded = false;
  let editingWeId = '';
  let draftScores = {};
  let draftOpen = {};
  let draftMeta = {};

  function getDraftKey() {
    return 'pm_v5_we_draft_' + ((state.currentUser && state.currentUser.uid) || 'ANON');
  }

  function safeParse(v, fb) {
    if (typeof v === 'object' && v !== null) return v;
    try { return JSON.parse(String(v || '')); } catch (e) { return fb; }
  }

  function normalizeScoresMap(raw) {
    const out = {};
    Object.keys(raw || {}).forEach(k => {
      const it = raw[k];
      out[k] = (it && typeof it === 'object')
        ? { score: Number(it.score || 0), note: String(it.note || '') }
        : { score: Number(it || 0), note: '' };
    });
    return out;
  }

  function loadWeDraft() {
    if (editingWeId) return;
    try {
      const d = JSON.parse(localStorage.getItem(getDraftKey()) || 'null');
      if (d) {
        if (d.scores) draftScores = normalizeScoresMap(d.scores);
        if (d.open) draftOpen = d.open;
        if (d.meta) draftMeta = d.meta;
      }
    } catch (e) {}
  }

  function saveWeDraft() {
    if (editingWeId) return;
    try {
      const val = (id, fb) => document.getElementById(id) ? document.getElementById(id).value : (fb || '');
      draftMeta = {
        wsId: val('we-ws-id', draftMeta.wsId),
        wsTitle: val('we-ws-title', draftMeta.wsTitle),
        wsDate: val('we-ws-date', draftMeta.wsDate),
        trainerName: val('we-trainer', draftMeta.trainerName),
        facilitatorName: val('we-fac', draftMeta.facilitatorName),
        location: val('we-loc', draftMeta.location),
        workshopType: val('we-type', draftMeta.workshopType),
        specialActivities: val('we-act', draftMeta.specialActivities)
      };
      localStorage.setItem(getDraftKey(), JSON.stringify({ scores: draftScores, open: draftOpen, meta: draftMeta }));
    } catch (e) {}
  }

  function clearWeDraft() {
    draftScores = {}; draftOpen = {}; draftMeta = {};
    try { localStorage.removeItem(getDraftKey()); } catch (e) {}
  }

  function calcWeLiveAvgs() {
    const b = { WS_SEC1: [], WS_SEC2: [], WS_SEC3: [] };
    weQuestions.forEach(q => {
      if (q.qType === 'TEXT' || q.track === 'WS_OPEN') return;
      const item = draftScores[q.qId];
      const sc = Number(item && typeof item === 'object' ? item.score : item);
      if (b[q.track] && sc >= 1 && sc <= 5) b[q.track].push(sc);
    });
    const avg = arr => arr.length ? (arr.reduce((x, y) => x + y, 0) / arr.length).toFixed(2) : '0.00';
    const all = b.WS_SEC1.concat(b.WS_SEC2, b.WS_SEC3);
    return { s1: avg(b.WS_SEC1), s2: avg(b.WS_SEC2), s3: avg(b.WS_SEC3), all: avg(all) };
  }

  PM.registerPage('workshop_eval', {
    title: 'تقييم الورش (23+4)',
    icon: '📝',
    render() {
      loadWeDraft();
      const f = flags();
      const canSubmit = f.canSubmitWorkshopEval;
      if (!canSubmit && weSubTab === 'form') weSubTab = 'list';

      const av = calcWeLiveAvgs();
      const editRec = editingWeId ? weEvals.find(e => e.evalId === editingWeId) : null;
      const m = editRec || draftMeta;

      const secTitles = {
        WS_SEC1: 'المحور الأول: أهداف الورشة والمحتوى العلمي',
        WS_SEC2: 'المحور الثاني: أداء المدرب ومهارات الإلقاء',
        WS_SEC3: 'المحور الثالث: التيسير والتنظيم والدعم الفني',
        WS_OPEN: 'المحور الرابع: التغذية الراجعة النوعية والمقترحات'
      };

      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">📝 استمارة تقييم الورش المعتمدة (23 + 4)</h2>
              <div class="muted">أي تقييم أقل من 4 نجوم يلزم بكتابة تبرير مهني، ويتم احتساب متوسط الورشة آلياً.</div>
            </div>
            <div class="tabs-bar" style="margin:0;border:none;padding:0;">
              ${canSubmit ? `<button type="button" class="tab-btn ${weSubTab === 'form' ? 'active' : ''}" onclick="PM.pages.workshop_eval.setTab('form')">${editRec ? '✏️ تعديل ومراجعة' : '➕ تقييم ورشة'}</button>` : ''}
              <button type="button" class="tab-btn ${weSubTab === 'list' ? 'active' : ''}" onclick="PM.pages.workshop_eval.setTab('list')">📋 السجل المرفوع (${weEvals.length})</button>
            </div>
          </div>

          ${!weLoaded ? '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>' : (
            weSubTab === 'form' ? `
              ${editRec ? `
                <div style="background:rgba(245,158,11,0.12);border:1px solid var(--warn);border-radius:10px;padding:9px 12px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                  <span>✏️ تعديل التقييم: <b class="mono">${esc(editRec.evalId)}</b> (${esc(editRec.evaluatorName)})</span>
                  <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.workshop_eval.resetForm()">إلغاء التعديل</button>
                </div>
              ` : `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
                  <span class="badge b-ok">💾 حفظ مسودة تلقائي مفعّل</span>
                  <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.workshop_eval.resetForm()">🧹 مسح المسودة</button>
                </div>
              `}

              <div class="grid-4" style="margin-bottom:14px;">
                <div class="kpi-box"><div><div class="kpi-lbl">م1: المحتوى</div><div class="kpi-num" id="we-s1">${av.s1}</div></div></div>
                <div class="kpi-box"><div><div class="kpi-lbl">م2: المدرب</div><div class="kpi-num" id="we-s2">${av.s2}</div></div></div>
                <div class="kpi-box"><div><div class="kpi-lbl">م3: التيسير</div><div class="kpi-num" id="we-s3">${av.s3}</div></div></div>
                <div class="kpi-box" style="border-color:var(--gold);"><div><div class="kpi-lbl">المتوسط العام</div><div class="kpi-num" id="we-all">${av.all}</div></div><span class="badge b-gold">/ 5</span></div>
              </div>

              <form onsubmit="PM.pages.workshop_eval.submitForm(event)">
                <div class="grid-3">
                  <div class="field"><label>الورشة *</label>
                    <select id="we-ws-id" onchange="PM.pages.workshop_eval.onPickWs()" ${editRec ? 'disabled' : ''}>
                      <option value="">-- اختر الورشة --</option>
                      ${weWorkshops.map(w => `<option value="${esc(w.wsId)}" ${m.wsId === w.wsId ? 'selected' : ''}>${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field"><label>عنوان الورشة *</label><input type="text" id="we-ws-title" required value="${esc(m.wsTitle || '')}" oninput="PM.pages.workshop_eval.onMeta()" /></div>
                  <div class="field"><label>تاريخ الورشة *</label><input type="date" id="we-ws-date" required value="${esc(m.wsDate || state.serverDate)}" oninput="PM.pages.workshop_eval.onMeta()" /></div>
                  <div class="field"><label>المدرب</label><input type="text" id="we-trainer" value="${esc(m.trainerName || '')}" oninput="PM.pages.workshop_eval.onMeta()" /></div>
                  <div class="field"><label>الميسّر</label><input type="text" id="we-fac" value="${esc(m.facilitatorName || '')}" oninput="PM.pages.workshop_eval.onMeta()" /></div>
                  <div class="field"><label>المنصة / المكان</label><input type="text" id="we-loc" value="${esc(m.location || 'أونلاين')}" oninput="PM.pages.workshop_eval.onMeta()" /></div>
                  <div class="field"><label>نوع الورشة</label><input type="text" id="we-type" value="${esc(m.workshopType || 'تفاعلية')}" oninput="PM.pages.workshop_eval.onMeta()" /></div>
                  <div class="field" style="grid-column:1 / -1;"><label>أنشطة خاصة / ملاحظة عامة</label><input type="text" id="we-act" value="${esc(m.specialActivities || '')}" oninput="PM.pages.workshop_eval.onMeta()" /></div>
                </div>

                ${['WS_SEC1', 'WS_SEC2', 'WS_SEC3'].map(tr => {
                  const qs = weQuestions.filter(q => q.track === tr);
                  if (!qs.length) return '';
                  return `<div class="card" style="background:rgba(11,4,22,0.55);margin-top:10px;">
                    <h4 style="margin:0 0 10px;color:var(--gold-light);">${esc(secTitles[tr])}</h4>
                    ${qs.map(q => {
                      const it = draftScores[q.qId] || {};
                      const sc = Number(it.score || 0);
                      const note = String(it.note || '');
                      const needNote = sc > 0 && sc < 4;
                      return `<div style="padding:9px 0;border-top:1px solid var(--border-soft);">
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                          <div style="flex:1;min-width:220px;font-size:13.5px;font-weight:700;"><span class="badge b-gold">${esc(q.qId)}</span> ${esc(q.questionText)}</div>
                          <div class="star-group" id="stars-${esc(q.qId)}">
                            ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="star-btn ${sc === n ? (n < 4 ? 'low-selected' : 'selected') : ''}" onclick="PM.pages.workshop_eval.setScore('${esc(q.qId)}',${n})">${n}</button>`).join('')}
                          </div>
                        </div>
                        <div id="nw-${esc(q.qId)}" class="${needNote || note ? '' : 'hidden'}" style="margin-top:6px;">
                          <input type="text" id="ni-${esc(q.qId)}" value="${esc(note)}" oninput="PM.pages.workshop_eval.setNote('${esc(q.qId)}',this.value)" placeholder="${needNote ? '⚠️ تبرير إلزامي (< 4 نجوم)' : 'ملاحظة اختيارية'}" style="${needNote ? 'border-color:var(--err);' : ''}" />
                        </div>
                      </div>`;
                    }).join('')}
                  </div>`;
                }).join('')}

                <div class="card" style="background:rgba(11,4,22,0.55);margin-top:10px;">
                  <h4 style="margin:0 0 10px;color:var(--gold-light);">${esc(secTitles.WS_OPEN)}</h4>
                  ${weQuestions.filter(q => q.track === 'WS_OPEN').map(q => `
                    <div class="field"><label>${esc(q.qId)} — ${esc(q.questionText)}</label>
                      <textarea rows="2" oninput="PM.pages.workshop_eval.setOpen('${esc(q.qId)}',this.value)">${esc(draftOpen[q.qId] || '')}</textarea>
                    </div>`).join('')}
                </div>

                ${editRec && f.canReviewWorkshopEval ? `
                  <div class="card" style="border-color:var(--info);background:rgba(59,130,246,0.08);">
                    <h4 style="margin:0 0 10px;color:#93c5fd;">🛡️ مراجعة واعتماد رئاسة التقييم</h4>
                    <div class="grid-2">
                      <div class="field"><label>الحالة</label>
                        <select id="we-rev-st">
                          <option value="PENDING_REVIEW" ${editRec.status === 'PENDING_REVIEW' ? 'selected' : ''}>قيد المراجعة</option>
                          <option value="REVIEWED" ${editRec.status === 'REVIEWED' ? 'selected' : ''}>تمت المراجعة</option>
                          <option value="APPROVED" ${editRec.status === 'APPROVED' ? 'selected' : ''}>معتمد رسمياً</option>
                        </select>
                      </div>
                      <div class="field"><label>ملاحظة رئاسة القسم</label><input type="text" id="we-rev-cmt" value="${esc(editRec.headMeComment || '')}" /></div>
                    </div>
                  </div>
                ` : ''}

                <div style="text-align:left;margin-top:12px;">
                  <button type="submit" id="btn-we-go" class="btn btn-gold" style="padding:11px 24px;">${editRec ? '💾 حفظ التعديل والاعتماد' : '🚀 إرسال استمارة التقييم'}</button>
                </div>
              </form>
            ` : `
              <div class="table-wrap"><table><thead><tr><th>الورشة</th><th>المقيّم</th><th>م1</th><th>م2</th><th>م3</th><th>المتوسط</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
                ${weEvals.length ? weEvals.map(ev => `
                  <tr>
                    <td><b>${esc(ev.wsTitle)}</b><br><span class="muted mono" style="font-size:11px;">${esc(ev.wsId)} • ${esc(ev.wsDate)}</span></td>
                    <td>${esc(ev.evaluatorName)}</td>
                    <td>${ev.sec1Avg}</td><td>${ev.sec2Avg}</td><td>${ev.sec3Avg}</td>
                    <td><span class="badge b-gold">${ev.overallAvg} / 5</span></td>
                    <td><span class="badge ${ev.status === 'APPROVED' ? 'b-ok' : 'b-warn'}">${esc(ev.status)}</span></td>
                    <td>
                      <div style="display:flex;gap:4px;">
                        <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.workshop_eval.viewEval('${esc(ev.evalId)}')">👁️</button>
                        ${f.canReviewWorkshopEval ? `<button type="button" class="btn btn-blue btn-sm" onclick="PM.pages.workshop_eval.loadEdit('${esc(ev.evalId)}')">✏️</button>` : ''}
                        ${f.isFounder ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.workshop_eval.delEval('${esc(ev.evalId)}')">🗑️</button>` : ''}
                      </div>
                    </td>
                  </tr>`).join('') : '<tr><td colspan="8" style="text-align:center;padding:22px;" class="muted">لا توجد استمارات متاحة للعرض.</td></tr>'}
              </tbody></table></div>
            `
          )}
        </div>`;
    },
    async onMount() { await this.fetchData(); },
    async fetchData() {
      try {
        const [evRes, wsRes] = await Promise.all([api('getWorkshopEvals', { wsId: 'ALL' }), api('listWorkshops', { sortOrder: 'DESC' })]);
        weQuestions = evRes.questions || [];
        weEvals = evRes.evaluations || [];
        weWorkshops = wsRes.workshops || [];
        weLoaded = true;
        if (state.activeTab === 'workshop_eval') {
          const box = document.getElementById('page-container'); if (box) box.innerHTML = this.render();
        }
      } catch (e) { toast(e.message, 'err'); }
    },
    setTab(t) { weSubTab = t; PM.navigate('workshop_eval'); },
    onMeta() { saveWeDraft(); },
    onPickWs() {
      const id = document.getElementById('we-ws-id')?.value;
      const w = weWorkshops.find(x => x.wsId === id); if (!w) return;
      document.getElementById('we-ws-title').value = w.title || '';
      document.getElementById('we-ws-date').value = w.wsDate || '';
      document.getElementById('we-trainer').value = w.trainerName || '';
      document.getElementById('we-fac').value = w.facilitatorName || '';
      document.getElementById('we-loc').value = w.location || 'أونلاين';
      saveWeDraft();
    },
    setScore(qId, sc) {
      const prev = draftScores[qId];
      draftScores[qId] = { score: sc, note: (prev && prev.note) || '' };
      saveWeDraft();
      const grp = document.getElementById('stars-' + qId);
      if (grp) Array.from(grp.children).forEach((b, i) => { b.className = 'star-btn' + (i + 1 === sc ? (sc < 4 ? 'low-selected' : 'selected') : ''); });
      const nw = document.getElementById('nw-' + qId), ni = document.getElementById('ni-' + qId);
      if (nw) nw.classList.toggle('hidden', sc >= 4 && !(ni && ni.value));
      if (ni) { ni.style.borderColor = sc < 4 ? 'var(--err)' : ''; ni.placeholder = sc < 4 ? '⚠️ تبرير إلزامي (< 4 نجوم)' : 'ملاحظة اختيارية'; }
      const av = calcWeLiveAvgs();
      ['s1', 's2', 's3', 'all'].forEach(k => { const el = document.getElementById('we-' + k); if (el) el.textContent = av[k]; });
    },
    setNote(qId, val) {
      const prev = draftScores[qId];
      draftScores[qId] = { score: Number((prev && prev.score) || 0), note: val };
      saveWeDraft();
    },
    setOpen(qId, val) { draftOpen[qId] = val; saveWeDraft(); },
    resetForm() { editingWeId = ''; clearWeDraft(); weSubTab = 'form'; PM.navigate('workshop_eval'); },
    loadEdit(evalId) {
      const ev = weEvals.find(x => x.evalId === evalId); if (!ev) return;
      editingWeId = ev.evalId;
      draftScores = normalizeScoresMap(safeParse(ev.scoresJson, {}));
      draftOpen = safeParse(ev.openJson, {});
      weSubTab = 'form'; PM.navigate('workshop_eval');
    },
    viewEval(evalId) {
      const ev = weEvals.find(x => x.evalId === evalId); if (!ev) return;
      const sc = normalizeScoresMap(safeParse(ev.scoresJson, {}));
      const op = safeParse(ev.openJson, {});
      const rows = weQuestions.filter(q => q.track !== 'WS_OPEN').map(q => {
        const it = sc[q.qId] || {};
        return `<tr><td class="mono">${esc(q.qId)}</td><td>${esc(q.questionText)}${it.note ? `<div style="color:#fca5a5;font-size:11px;">التبرير: ${esc(it.note)}</div>` : ''}</td><td><b>${it.score || '—'}</b>/5</td></tr>`;
      }).join('');
      const opHtml = weQuestions.filter(q => q.track === 'WS_OPEN').map(q => `<div><b>${esc(q.questionText)}</b> <span class="muted">${esc(op[q.qId] || 'لا يوجد')}</span></div>`).join('');
      PM.openModal(`
        <h3 class="card-title">📋 تفاصيل تقييم: ${esc(ev.wsTitle)}</h3>
        <div class="muted" style="margin-bottom:10px;">المقيّم: <b>${esc(ev.evaluatorName)}</b> • المتوسط: <b class="gold-text">${ev.overallAvg}/5</b></div>
        <div class="table-wrap" style="max-height:50vh;overflow-y:auto;margin-bottom:10px;"><table><thead><tr><th>#</th><th>البند</th><th>الدرجة</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="card" style="background:rgba(11,4,22,0.65);font-size:12.5px;line-height:1.8;">${opHtml}</div>
        <div style="text-align:left;"><button type="button" class="btn btn-gold btn-sm" onclick="PM.closeModal()">إغلاق</button></div>
      `);
    },
    async submitForm(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-we-go'); btn.disabled = true;
      const payload = {
        evalId: editingWeId || undefined,
        wsId: document.getElementById('we-ws-id')?.value || '',
        wsTitle: document.getElementById('we-ws-title').value.trim(),
        wsDate: document.getElementById('we-ws-date').value,
        trainerName: document.getElementById('we-trainer').value.trim(),
        facilitatorName: document.getElementById('we-fac').value.trim(),
        location: document.getElementById('we-loc').value.trim(),
        workshopType: document.getElementById('we-type').value.trim(),
        specialActivities: document.getElementById('we-act').value.trim(),
        scores: draftScores, open: draftOpen
      };
      if (editingWeId) {
        const s = document.getElementById('we-rev-st'), c = document.getElementById('we-rev-cmt');
        if (s) payload.status = s.value; if (c) payload.headMeComment = c.value.trim();
      }
      try {
        const res = await api('submitWorkshopEval', payload);
        toast('تم حفظ تقييم الورشة بنجاح (المتوسط: ' + res.overallAvg + '/5) ✅', 'ok');
        editingWeId = ''; clearWeDraft(); weSubTab = 'list';
        await this.fetchData();
      } catch (err) { toast(err.message, 'err'); btn.disabled = false; }
    },
    async delEval(evalId) {
      if (!confirm('حذف استمارة التقييم؟')) return;
      try { await api('deleteWorkshopEval', { evalId }); toast('تم حذف الاستمارة.', 'info'); this.fetchData(); }
      catch (e) { toast(e.message, 'err'); }
    }
  });

  // ---------------- 2. التقييم الشهري، بطاقة 360°، القادة، ومحلل الشخصية ----------------
  let meTab = 'scoreboard360'; // 'scoreboard360' | 'evaluate_members' | 'evaluate_leaders'
  let meMonth = '';
  let mePath = '';
  let scoreboardData = null;
  let memberScope = null;
  let leaderScope = null;
  let meFormScores = {};
  let ldFormScores = {};

  PM.registerPage('member_evals', {
    title: 'التقييمات وبطاقة 360°',
    icon: '⭐',
    render() {
      const f = flags();
      const month = meMonth || state.currentMonth || state.serverDate.slice(0, 7);
      if (meTab === 'evaluate_members' && !f.canEvaluateMembers) meTab = 'scoreboard360';
      if (meTab === 'evaluate_leaders' && !f.canEvaluateLeaders) meTab = 'scoreboard360';

      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">⭐ التقييم الشهري، بطاقة 360° ومحلل الشخصية</h2>
              <div class="muted">رؤية هرمية محكومة بالصلاحيات لدمج درجات المقيّمين والقادة وصافي النقاط والانضباط.</div>
            </div>
            <input type="month" value="${esc(month)}" style="max-width:170px;" onchange="PM.pages.member_evals.onMonthChange(this.value)" />
          </div>

          <div class="tabs-bar">
            <button type="button" class="tab-btn ${meTab === 'scoreboard360' ? 'active' : ''}" onclick="PM.pages.member_evals.setTab('scoreboard360')">🎯 بطاقة 360° الشهرية</button>
            ${f.canEvaluateMembers ? `<button type="button" class="tab-btn ${meTab === 'evaluate_members' ? 'active' : ''}" onclick="PM.pages.member_evals.setTab('evaluate_members')">📝 تقييم الأعضاء</button>` : ''}
            ${f.canEvaluateLeaders ? `<button type="button" class="tab-btn ${meTab === 'evaluate_leaders' ? 'active' : ''}" onclick="PM.pages.member_evals.setTab('evaluate_leaders')">👑 تقييم القادة والمواقف</button>` : ''}
          </div>

          <div id="me-body">${this.renderBody()}</div>
        </div>`;
    },
    async onMount() { await this.loadCurrentTab(); },
    onMonthChange(m) { meMonth = m; scoreboardData = null; memberScope = null; leaderScope = null; this.loadCurrentTab(); },
    setTab(t) { meTab = t; PM.navigate('member_evals'); },
    async loadCurrentTab() {
      const m = meMonth || state.currentMonth || state.serverDate.slice(0, 7);
      try {
        if (meTab === 'scoreboard360') scoreboardData = await api('get360Scoreboard', { monthKey: m });
        else if (meTab === 'evaluate_members') memberScope = await api('getMemberEvalScope', { monthKey: m, path: mePath });
        else if (meTab === 'evaluate_leaders') leaderScope = await api('getLeaderEvalWorkspace', { monthKey: m });
        const b = document.getElementById('me-body'); if (b) b.innerHTML = this.renderBody();
      } catch (e) { toast(e.message, 'err'); }
    },
    renderBody() {
      if (meTab === 'scoreboard360') return this.render360();
      if (meTab === 'evaluate_members') return this.renderMemberEvalForm();
      return this.renderLeaderEvalForm();
    },
    render360() {
      if (!scoreboardData) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const cards = scoreboardData.cards || [];
      if (!cards.length) return '<p class="muted">لا توجد بطاقات متاحة للعرض في هذا الشهر.</p>';
      return `
        <div class="table-wrap"><table>
          <thead><tr><th>العضو والقسم</th><th>تقييم M&E (/20)</th><th>تقييم الليدر (/20)</th><th>المجمّع (/40)</th><th>صافي الشهر / الإجمالي</th><th>الإنذارات</th><th>الحالة والملف</th></tr></thead>
          <tbody>
            ${cards.map((c, idx) => `
              <tr>
                <td><b>${esc(c.fullName)}</b><br><span class="muted" style="font-size:11px;">${esc(c.empCode)} • ${esc(c.department)}</span></td>
                <td><b>${c.meScore20 !== null ? c.meScore20 : '—'}</b></td>
                <td><b>${c.leaderScore20 !== null ? c.leaderScore20 : '—'}</b></td>
                <td><span class="badge b-gold">${c.combinedEval40} / 40</span></td>
                <td><b>${c.monthlyPointsNet >= 0 ? '+' : ''}${c.monthlyPointsNet}</b> <span class="muted">(كلّي: ${c.totalPoints})</span></td>
                <td>🟢${c.activeGreenWarnings} 🟡${c.activeYellowWarnings}</td>
                <td>
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                    <span class="badge ${c.isOnLeave ? 'b-warn' : 'b-info'}">${esc(c.standingLabel)}</span>
                    ${c.personalityProfile ? `<button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.member_evals.openPersonality(${idx})">🧠 الشخصية</button>` : ''}
                  </div>
                </td>
              </tr>`).join('')}
          </tbody>
        </table></div>`;
    },
    openPersonality(idx) {
      const c = scoreboardData && scoreboardData.cards && scoreboardData.cards[idx];
      if (!c || !c.personalityProfile) return;
      const p = c.personalityProfile;
      PM.openModal(`
        <h3 class="card-title">🧠 ملف الشخصية الذكي وطريقة التعامل: ${esc(c.fullName)}</h3>
        <div class="card" style="background:rgba(11,4,22,0.7);border-color:var(--gold);margin:12px 0;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <strong style="font-size:16px;color:var(--gold-light);">${esc(p.primaryArchetypeLabel)}</strong>
            <span class="badge b-ok">ثقة التحليل: ${Number(p.confidencePercent || 35)}% (${Number(p.signalsCount || 1)} إشارة)</span>
          </div>
          ${p.mbtiApplied ? `<div class="muted" style="margin-bottom:8px;">نمط MBTI المدمج: <b class="mono">${esc(p.mbtiApplied)}</b></div>` : ''}
          <p style="margin:6px 0;"><b style="color:#6ee7b7;">💪 نقاط القوة:</b> ${esc(p.strengths)}</p>
          <p style="margin:6px 0;"><b style="color:#fcd34d;">⚠️ نقاط الانتباه:</b> ${esc(p.caution)}</p>
          <div style="background:rgba(212,175,55,0.12);border:1px solid var(--border-gold);padding:10px;border-radius:10px;margin-top:10px;">
            <b style="color:var(--gold-light);">🧭 الطريقة المثلى للتعامل وتوجيهه:</b><br>${esc(p.handlingGuide)}
          </div>
        </div>
        ${(p.recentObservations && p.recentObservations.length) ? `
          <h4 style="margin:8px 0;color:var(--gold-light);">آخر المواقف والإشارات المرصودة:</h4>
          <ul style="padding-right:18px;font-size:12.5px;line-height:1.7;">${p.recentObservations.map(o => `<li><b>${esc(o.date)}</b> (${esc(o.source)}): ${esc(o.note)}</li>`).join('')}</ul>
        ` : ''}
        <div style="text-align:left;"><button type="button" class="btn btn-gold btn-sm" onclick="PM.closeModal()">إغلاق</button></div>
      `);
    },

    renderMemberEvalForm() {
      if (!memberScope) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const s = memberScope;
      const qs = s.questions || [];
      const sumScore = qs.reduce((acc, q) => acc + Number(meFormScores[q.qId] || 0), 0);

      return `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <div>
            <span class="badge b-gold">${esc(s.trackTitleAr)}</span>
            <span class="muted" style="margin-right:8px;">متاح للتقييم في نطاقك: <b>${s.eligibleTargets.length}</b> عضو</span>
          </div>
          ${s.canSwitchPath ? `
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-sm ${s.evaluatorTrack === 'ME' ? 'btn-gold' : 'btn-outline'}" onclick="PM.pages.member_evals.switchPath('ME')">مسار التقييم (M&E)</button>
              <button type="button" class="btn btn-sm ${s.evaluatorTrack === 'LEADER' ? 'btn-gold' : 'btn-outline'}" onclick="PM.pages.member_evals.switchPath('LEADER')">مسار قيادة القسم</button>
            </div>
          ` : ''}
        </div>

        <form onsubmit="PM.pages.member_evals.submitMemEval(event)" class="card" style="background:rgba(11,4,22,0.55);">
          <div class="grid-3">
            <div class="field"><label>اختر العضو المستهدف *</label>
              <select id="me-tgt" required onchange="PM.pages.member_evals.prefillMemEval(this.value)">
                <option value="">-- اختر العضو --</option>
                ${s.eligibleTargets.map(u => `<option value="${esc(u.uid)}">${esc(u.fullName)} (${esc(u.department)})${s.submittedThisMonth[u.uid] ? ' ✓' : ''}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>الأسبوع / الفترة</label>
              <select id="me-week"><option value="تقييم شهري">تقييم شهري شامل</option><option value="الأسبوع 1">الأسبوع 1</option><option value="الأسبوع 2">الأسبوع 2</option><option value="الأسبوع 3">الأسبوع 3</option><option value="الأسبوع 4">الأسبوع 4</option></select>
            </div>
            <div class="kpi-box" style="margin-bottom:12px;"><div><div class="kpi-lbl">الدرجة المحسوبة</div><div class="kpi-num" id="me-live-20">${sumScore}</div></div><span class="badge b-gold">/ 20</span></div>
          </div>

          ${qs.map(q => {
            const cur = Number(meFormScores[q.qId] || 0);
            return `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 0;border-top:1px solid var(--border-soft);">
              <span style="font-size:13px;font-weight:700;">${esc(q.questionText)}</span>
              <div class="star-group" id="me-st-${esc(q.qId)}">
                ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="star-btn ${cur === n ? 'selected' : ''}" onclick="PM.pages.member_evals.setMeScore('${esc(q.qId)}',${n})">${n}</button>`).join('')}
              </div>
            </div>`;
          }).join('')}

          <div class="grid-2" style="margin-top:10px;">
            <div class="field"><label>موقف سلوكي موثق (لتحليل الشخصية)</label><input type="text" id="me-inc" placeholder="موقف إيجابي أو سلبي..." /></div>
            <div class="field"><label>التوصيات / القرار</label><input type="text" id="me-rec" placeholder="يستمر / ترقية / متابعة..." /></div>
          </div>
          <div class="field"><label>ملاحظات التقييم التفصيلية</label><textarea id="me-notes" rows="2"></textarea></div>
          <button type="submit" class="btn btn-gold">💾 اعتماد وحفظ تقييم العضو</button>
        </form>

        <h4 style="color:var(--gold-light);margin:14px 0 8px;">التقييمات المسجلة هذا الشهر (${Object.keys(s.submittedThisMonth).length}):</h4>
        <div class="table-wrap"><table><thead><tr><th>العضو</th><th>الدرجة</th><th>الملاحظات</th><th>حذف</th></tr></thead><tbody>
          ${Object.values(s.submittedThisMonth).map(ev => `
            <tr>
              <td><b>${esc(ev.targetName)}</b> <span class="muted">(${esc(ev.targetDept)})</span></td>
              <td><span class="badge b-gold">${ev.scoreTotal} / 20</span></td>
              <td style="font-size:12px;">${esc(ev.notes || '—')}</td>
              <td>${flags().isFounder ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.member_evals.delMemEval('${esc(ev.evalId)}')">🗑️</button>` : '—'}</td>
            </tr>`).join('') || '<tr><td colspan="4" style="text-align:center;" class="muted">لا توجد تقييمات مسجلة بعد.</td></tr>'}
        </tbody></table></div>
      `;
    },
    switchPath(p) { mePath = p; memberScope = null; this.loadCurrentTab(); },
    setMeScore(qId, n) {
      meFormScores[qId] = n;
      const g = document.getElementById('me-st-' + qId);
      if (g) Array.from(g.children).forEach((b, i) => b.className = 'star-btn' + (i + 1 === n ? ' selected' : ''));
      const sum = (memberScope.questions || []).reduce((a, q) => a + Number(meFormScores[q.qId] || 0), 0);
      const el = document.getElementById('me-live-20'); if (el) el.textContent = String(sum);
    },
    prefillMemEval(uid) {
      const ev = memberScope && memberScope.submittedThisMonth && memberScope.submittedThisMonth[uid];
      meFormScores = {};
      if (ev) {
        const cr = safeParse(ev.criteriaJson, []);
        (Array.isArray(cr) ? cr : []).forEach(c => { if (c.qId) meFormScores[c.qId] = Number(c.score || 0); });
        if (document.getElementById('me-notes')) document.getElementById('me-notes').value = ev.notes || '';
        if (document.getElementById('me-rec')) document.getElementById('me-rec').value = ev.recommendations || '';
      }
      (memberScope.questions || []).forEach(q => {
        const sc = Number(meFormScores[q.qId] || 0);
        const g = document.getElementById('me-st-' + q.qId);
        if (g) Array.from(g.children).forEach((b, i) => b.className = 'star-btn' + (i + 1 === sc ? ' selected' : ''));
      });
      const el = document.getElementById('me-live-20');
      if (el) el.textContent = String((memberScope.questions || []).reduce((a, q) => a + Number(meFormScores[q.qId] || 0), 0));
    },
    async submitMemEval(e) {
      e.preventDefault();
      const qs = memberScope.questions || [];
      const criteria = qs.map(q => ({ qId: q.qId, score: Number(meFormScores[q.qId] || 0), maxScore: q.maxScore || 5, weight: q.weight || 1 }));
      if (criteria.some(c => c.score < 1)) { toast('يرجى تقييم جميع المعايير الأربعة.', 'warn'); return; }
      const incTxt = document.getElementById('me-inc').value.trim();
      try {
        await api('submitMemberEval', {
          targetUid: document.getElementById('me-tgt').value,
          monthKey: memberScope.monthKey,
          week: document.getElementById('me-week').value,
          evaluatorTrack: memberScope.evaluatorTrack,
          criteria,
          incidents: incTxt ? [{ text: incTxt }] : [],
          notes: document.getElementById('me-notes').value.trim(),
          recommendations: document.getElementById('me-rec').value.trim()
        });
        meFormScores = {};
        toast('تم اعتماد تقييم العضو وتحديث ملف شخصيته بنجاح ✅', 'ok');
        this.loadCurrentTab();
      } catch (err) { toast(err.message, 'err'); }
    },
    async delMemEval(evalId) {
      if (!confirm('حذف التقييم؟')) return;
      try { await api('deleteMemberEval', { evalId }); this.loadCurrentTab(); } catch (e) { toast(e.message, 'err'); }
    },

    renderLeaderEvalForm() {
      if (!leaderScope) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const ls = leaderScope;
      const qs = ls.questions || [];
      const maxRaw = qs.length * 5 || 20;
      const rawSum = qs.reduce((a, q) => a + Number(ldFormScores[q.qId] || 0), 0);
      const calc10 = maxRaw ? ((rawSum / maxRaw) * 10).toFixed(1) : '0';

      return `
        <div class="grid-2">
          <form onsubmit="PM.pages.member_evals.submitLeaderEval(event)" class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <h3 class="card-title" style="margin-bottom:10px;">👑 التقييم الشهري للقادة والنواب (/10)</h3>
            <div class="grid-2">
              <div class="field"><label>القائد / النائب المستهدف *</label>
                <select id="ld-uid" required><option value="">-- اختر --</option>${ls.leaders.map(l => `<option value="${esc(l.uid)}">${esc(l.fullName)} (${esc(l.subRole || l.department)})</option>`).join('')}</select>
              </div>
              <div class="kpi-box" style="margin-bottom:12px;"><div><div class="kpi-lbl">الدرجة المحسوبة</div><div class="kpi-num" id="ld-live-10">${calc10}</div></div><span class="badge b-gold">/ 10</span></div>
            </div>
            ${qs.map(q => {
              const cur = Number(ldFormScores[q.qId] || 0);
              return `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;padding:7px 0;border-top:1px solid var(--border-soft);">
                <span style="font-size:12.5px;font-weight:700;">${esc(q.questionText)}</span>
                <div class="star-group" id="ld-st-${esc(q.qId)}">
                  ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="star-btn ${cur === n ? 'selected' : ''}" onclick="PM.pages.member_evals.setLdScore('${esc(q.qId)}',${n})">${n}</button>`).join('')}
                </div>
              </div>`;
            }).join('')}
            <div class="grid-2" style="margin-top:8px;">
              <div class="field"><label>مكافأة نقاط مرافقة (عند الإنشاء)</label><input type="number" id="ld-pts" value="0" /></div>
              <div class="field"><label>موقف سلوكي مرصود</label><input type="text" id="ld-inc" placeholder="لتحليل الشخصية التدريجي..." /></div>
            </div>
            <div class="field"><label>ملاحظات التقييم القيادي</label><textarea id="ld-notes" rows="2"></textarea></div>
            <button type="submit" class="btn btn-gold">💾 اعتماد تقييم القائد</button>
          </form>

          <!-- تسجيل موقف سلوكي فوري لبناء ملف الشخصية -->
          <form onsubmit="PM.pages.member_evals.submitIncident(event)" class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <h3 class="card-title" style="margin-bottom:10px;">🧠 تسجيل موقف سلوكي فوري (محلل الشخصية)</h3>
            <p class="muted">يغذّي الذكاء المصغّر لتحديث تصنيف شخصية العضو وطريقة التعامل المثلى معه تدريجياً.</p>
            <div class="field"><label>العضو / القائد *</label>
              <select id="inc-uid" required><option value="">-- اختر --</option>${state.lightUsers.filter(u => u.role !== 'FOUNDER').map(u => `<option value="${esc(u.uid)}">${esc(u.fullName)} (${esc(u.department)})</option>`).join('')}</select>
            </div>
            <div class="field"><label>طبيعة الموقف</label>
              <select id="inc-sent"><option value="POSITIVE">🌟 موقف إيجابي / مبادرة</option><option value="NEUTRAL">📌 ملاحظة تنظيمية محايدة</option><option value="NEGATIVE">⚠️ موقف سلبي / يحتاج متابعة</option></select>
            </div>
            <div class="field"><label>وصف الموقف أو الرسالة *</label><textarea id="inc-txt" required rows="3" placeholder="مثال: بادر بتغطية ميسّر غائب بسرعة ودقة..."></textarea></div>
            <button type="submit" class="btn btn-emerald">⚡ تغذية محلل الشخصية وحفظ الموقف</button>
          </form>
        </div>

        <div class="table-wrap" style="margin-top:14px;"><table><thead><tr><th>القائد</th><th>القسم</th><th>الدرجة</th><th>الملاحظات</th><th>حذف</th></tr></thead><tbody>
          ${(ls.monthEvaluations || []).map(ev => `
            <tr>
              <td><b>${esc(ev.leaderName)}</b></td><td>${esc(ev.department)}</td>
              <td><span class="badge b-gold">${ev.scoreTotal} / 10</span></td>
              <td style="font-size:12px;">${esc(ev.notes || '—')}</td>
              <td>${ls.isFounder ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.member_evals.delLeaderEval('${esc(ev.lEvalId)}')">🗑️</button>` : '—'}</td>
            </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;" class="muted">لا توجد تقييمات قادة لهذا الشهر.</td></tr>'}
        </tbody></table></div>
      `;
    },
    setLdScore(qId, n) {
      ldFormScores[qId] = n;
      const g = document.getElementById('ld-st-' + qId);
      if (g) Array.from(g.children).forEach((b, i) => b.className = 'star-btn' + (i + 1 === n ? ' selected' : ''));
      const qs = (leaderScope && leaderScope.questions) || [];
      const sum = qs.reduce((a, q) => a + Number(ldFormScores[q.qId] || 0), 0);
      const el = document.getElementById('ld-live-10'); if (el) el.textContent = qs.length ? ((sum / (qs.length * 5)) * 10).toFixed(1) : '0';
    },
    async submitLeaderEval(e) {
      e.preventDefault();
      const qs = (leaderScope && leaderScope.questions) || [];
      const criteria = qs.map(q => ({ qId: q.qId, score: Number(ldFormScores[q.qId] || 0), maxScore: 5, weight: 1 }));
      if (criteria.some(c => c.score < 1)) { toast('قيّم جميع المعايير أولاً.', 'warn'); return; }
      const incTxt = document.getElementById('ld-inc').value.trim();
      try {
        await api('submitLeaderEval', {
          leaderUid: document.getElementById('ld-uid').value,
          monthKey: leaderScope.monthKey,
          criteria, actionPoints: Number(document.getElementById('ld-pts').value || 0),
          incidents: incTxt ? [incTxt] : [],
          notes: document.getElementById('ld-notes').value.trim()
        });
        ldFormScores = {};
        toast('تم اعتماد تقييم القائد وتحديث شخصيته ✅', 'ok');
        this.loadCurrentTab();
      } catch (err) { toast(err.message, 'err'); }
    },
    async submitIncident(e) {
      e.preventDefault();
      try {
        const res = await api('recordBehavioralIncident', {
          targetUid: document.getElementById('inc-uid').value,
          sentiment: document.getElementById('inc-sent').value,
          incidentText: document.getElementById('inc-txt').value.trim()
        });
        toast('تم تحليل الموقف وتحديث التصنيف: ' + (res.personalityProfile ? res.personalityProfile.primaryArchetypeLabel : '') + ' ✅', 'ok');
        document.getElementById('inc-txt').value = '';
      } catch (err) { toast(err.message, 'err'); }
    },
    async delLeaderEval(lEvalId) {
      if (!confirm('حذف تقييم القائد؟')) return;
      try { await api('deleteLeaderEval', { lEvalId }); this.loadCurrentTab(); } catch (e) { toast(e.message, 'err'); }
    }
  });
})();