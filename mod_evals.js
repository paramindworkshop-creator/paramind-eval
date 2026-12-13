// ============================================================================
// PARAMIND OS v4.2 — mod_evals.js
// المهمة: استمارة تقييم الورش (23+4) بتبرير إلزامي < 4 وسجل المراجعة
// ============================================================================

(function () {
  const { esc, toast, api, state } = window.PM;

  let subTab = 'form'; // 'form' | 'list'
  let editingEvalId = '';
  let draftScores = {}; // { Q1: { score: 5, note: '' }, ... }
  let draftOpen = {};   // { O1: '', ... }

  function secKey(s) {
    const str = String(s || '');
    if (str === 'SEC1' || str.indexOf('الأول') !== -1) return 'SEC1';
    if (str === 'SEC2' || str.indexOf('الثاني') !== -1) return 'SEC2';
    if (str === 'SEC3' || str.indexOf('الثالث') !== -1) return 'SEC3';
    return 'OPEN';
  }

  function safeParse(str, fb) {
    if (typeof str === 'object' && str !== null) return str;
    try { return JSON.parse(String(str || '')); } catch (e) { return fb; }
  }

  function calcLiveAvgs() {
    const qs = state.evalQuestions || [];
    const buckets = { SEC1: [], SEC2: [], SEC3: [] };
    qs.forEach(q => {
      if (String(q.type || 'SCALE_5') === 'TEXT') return;
      const k = secKey(q.section);
      const val = Number(draftScores[q.id] && draftScores[q.id].score);
      if (buckets[k] && val >= 1 && val <= 5) buckets[k].push(val);
    });
    const avg = arr => arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2) : '0.00';
    const all = buckets.SEC1.concat(buckets.SEC2, buckets.SEC3);
    return {
      s1: avg(buckets.SEC1),
      s2: avg(buckets.SEC2),
      s3: avg(buckets.SEC3),
      all: avg(all),
      answered: all.length
    };
  }

  PM.registerPage('workshop_eval', {
    title: 'تقييم الورش (M&E)',
    icon: '📝',
    render() {
      const u = state.currentUser;
      const canReview = u.role === 'FOUNDER' || u.role === 'ME_LEADER' || u.canEditWorkshopEvals;
      const qs = state.evalQuestions || [];
      const secTitles = {
        SEC1: 'المحور الأول: نجاح الورشة والمحتوى العلمي',
        SEC2: 'المحور الثاني: تقييم أداء المدرب ومهارات الإلقاء',
        SEC3: 'المحور الثالث: تقييم التيسير والتنظيم والدعم الفني',
        OPEN: 'المحور الرابع: التغذية الراجعة النوعية والمقترحات'
      };
      const avgs = calcLiveAvgs();
      const editRec = editingEvalId ? state.workshopEvals.find(x => String(x.evalId) === editingEvalId) : null;

      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">📝 نظام تقييم الورش التدريبية (معيار الجودة 23 + 4)</h2>
              <div class="muted">قاعدة الجودة الصارمة: أي تقييم أقل من 4 نجوم (1، 2، أو 3) يُلزم كتابة تبرير موضوعي واضح.</div>
            </div>
            <div class="tabs-bar" style="margin:0;border:none;padding:0;">
              <button class="tab-btn ${subTab === 'form' ? 'active' : ''}" onclick="PM.pages.workshop_eval.switchSub('form')">${editRec ? '✏️ تعديل التقييم' : '➕ تعبئة تقييم جديد'}</button>
              <button class="tab-btn ${subTab === 'list' ? 'active' : ''}" onclick="PM.pages.workshop_eval.switchSub('list')">📋 السجل المرفوع (${state.workshopEvals.length})</button>
            </div>
          </div>

          ${subTab === 'form' ? `
            ${editRec ? `
              <div style="background:rgba(245,158,11,0.14);border:1px solid var(--warn);border-radius:12px;padding:10px 14px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <span>✏️ وضع التعديل والمراجعة للتقييم: <b class="mono">${esc(editRec.evalId)}</b> (المقيّم الأصلي: <b>${esc(editRec.evaluatorName)}</b>)</span>
                <button class="btn btn-outline btn-sm" onclick="PM.pages.workshop_eval.resetForm()">إلغاء التعديل والبدء بجديد</button>
              </div>
            ` : ''}

            <div class="grid-4" style="margin-bottom:14px;">
              <div class="kpi-box"><div><div class="kpi-lbl">المحور 1 (المحتوى)</div><div class="kpi-num" id="we-avg-s1">${avgs.s1}</div></div></div>
              <div class="kpi-box"><div><div class="kpi-lbl">المحور 2 (المدرب)</div><div class="kpi-num" id="we-avg-s2">${avgs.s2}</div></div></div>
              <div class="kpi-box"><div><div class="kpi-lbl">المحور 3 (التيسير)</div><div class="kpi-num" id="we-avg-s3">${avgs.s3}</div></div></div>
              <div class="kpi-box" style="border-color:var(--gold);"><div><div class="kpi-lbl">المتوسط العام</div><div class="kpi-num" id="we-avg-all">${avgs.all}</div></div><span class="badge b-gold">/ 5</span></div>
            </div>

            <form onsubmit="PM.pages.workshop_eval.submitForm(event)">
              <div class="grid-3">
                <div class="field">
                  <label>اختر الورشة من الجدول *</label>
                  <select id="we-ws-id" onchange="PM.pages.workshop_eval.onPickWorkshop()" ${editRec ? 'disabled' : ''}>
                    <option value="">-- اختر الورشة --</option>
                    ${state.workshops.map(w => `<option value="${esc(w.wsId)}" ${(editRec && editRec.wsId === w.wsId) ? 'selected' : ''}>${esc(w.wsId)} — ${esc(w.title)} (${esc(w.date)})</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label>عنوان الورشة *</label>
                  <input type="text" id="we-ws-title" required value="${esc(editRec ? editRec.wsTitle : '')}" />
                </div>
                <div class="field">
                  <label>تاريخ الورشة *</label>
                  <input type="date" id="we-ws-date" required value="${esc(editRec ? editRec.wsDate : '')}" />
                </div>
                <div class="field">
                  <label>المدرب</label>
                  <input type="text" id="we-trainer" value="${esc(editRec ? editRec.trainerName : '')}" />
                </div>
                <div class="field">
                  <label>الميسّر الأساسي</label>
                  <input type="text" id="we-facilitator" value="${esc(editRec ? editRec.facilitatorName : '')}" />
                </div>
                <div class="field">
                  <label>مكان/منصة الانعقاد</label>
                  <input type="text" id="we-location" value="${esc(editRec ? editRec.location : 'Google Meet')}" />
                </div>
                <div class="field">
                  <label>نوع الورشة</label>
                  <input type="text" id="we-type" value="${esc(editRec ? editRec.workshopType : 'أونلاين تفاعلية')}" />
                </div>
                <div class="field">
                  <label>الأنشطة الخاصة / الملاحظة</label>
                  <input type="text" id="we-activities" value="${esc(editRec ? editRec.specialActivities : '')}" placeholder="تمارين كسر جمود، نقاش مفتوح..." />
                </div>
                <div class="field">
                  <label>رقم مهمة الطابور (إن وجد)</label>
                  <input type="text" id="we-qid" dir="ltr" value="${esc(editRec ? editRec.qSystemId : '')}" />
                </div>
              </div>

              ${['SEC1', 'SEC2', 'SEC3'].map(sk => {
                const secQs = qs.filter(q => secKey(q.section) === sk);
                if (!secQs.length) return '';
                return `
                  <div class="card" style="background:rgba(11,4,22,0.55);margin-top:12px;">
                    <h4 style="margin:0 0 12px;color:var(--gold-light);">${esc(secTitles[sk])}</h4>
                    ${secQs.map((q, idx) => {
                      const cur = draftScores[q.id] || { score: 0, note: '' };
                      const needNote = cur.score > 0 && cur.score < 4;
                      return `
                        <div style="padding:10px 0;border-top:1px solid var(--border-soft);">
                          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
                            <div style="flex:1;min-width:240px;font-size:13.5px;font-weight:700;">
                              <span class="badge b-gold">${esc(q.id)}</span> ${esc(q.text)}
                            </div>
                            <div class="star-group" id="stars-${esc(q.id)}">
                              ${[1, 2, 3, 4, 5].map(n => {
                                const cls = cur.score === n ? (n < 4 ? 'low-selected' : 'selected') : '';
                                return `<button type="button" class="star-btn ${cls}" onclick="PM.pages.workshop_eval.setScore('${esc(q.id)}', ${n})">${n}</button>`;
                              }).join('')}
                            </div>
                          </div>
                          <div id="note-wrap-${esc(q.id)}" class="${needNote || cur.note ? '' : 'hidden'}" style="margin-top:8px;">
                            <input type="text" id="note-inp-${esc(q.id)}" value="${esc(cur.note || '')}"
                              oninput="PM.pages.workshop_eval.setNote('${esc(q.id)}', this.value)"
                              placeholder="${needNote ? '⚠️ تبرير إلزامي: لماذا كان التقييم أقل من 4 نجوم؟' : 'ملاحظة إضافية (اختياري)...'}"
                              style="${needNote ? 'border-color:var(--err);' : ''}" />
                          </div>
                        </div>`;
                    }).join('')}
                  </div>`;
              }).join('')}

              <div class="card" style="background:rgba(11,4,22,0.55);margin-top:12px;">
                <h4 style="margin:0 0 12px;color:var(--gold-light);">${esc(secTitles.OPEN)}</h4>
                ${qs.filter(q => secKey(q.section) === 'OPEN').map(q => `
                  <div class="field">
                    <label>${esc(q.id)} — ${esc(q.text)}</label>
                    <textarea rows="2" oninput="PM.pages.workshop_eval.setOpen('${esc(q.id)}', this.value)">${esc(draftOpen[q.id] || '')}</textarea>
                  </div>
                `).join('')}
              </div>

              ${editRec && canReview ? `
                <div class="card" style="border-color:var(--info);background:rgba(59,130,246,0.08);">
                  <h4 style="margin:0 0 10px;color:#93c5fd;">🛡️ اعتماد ومراجعة رئاسة التقييم / الإدارة</h4>
                  <div class="grid-2">
                    <div class="field">
                      <label>حالة الاعتماد</label>
                      <select id="we-rev-status">
                        <option value="PENDING_REVIEW" ${editRec.status === 'PENDING_REVIEW' ? 'selected' : ''}>قيد المراجعة</option>
                        <option value="REVIEWED" ${editRec.status === 'REVIEWED' ? 'selected' : ''}>تمت المراجعة</option>
                        <option value="APPROVED" ${editRec.status === 'APPROVED' ? 'selected' : ''}>معتمد رسمياً</option>
                      </select>
                    </div>
                    <div class="field">
                      <label>ملاحظة رئيس/ة قسم التقييم</label>
                      <input type="text" id="we-head-comment" value="${esc(editRec.headMeComment || '')}" />
                    </div>
                  </div>
                </div>
              ` : ''}

              <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;">
                <button type="submit" id="btn-we-submit" class="btn btn-gold" style="padding:12px 24px;font-size:14px;">
                  ${editRec ? '💾 حفظ التعديلات والاعتماد' : '🚀 إرسال استمارة تقييم الورشة'}
                </button>
              </div>
            </form>
          ` : `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>الورشة والتاريخ</th>
                    <th>المقيّم</th>
                    <th>م1 (محتوى)</th>
                    <th>م2 (مدرب)</th>
                    <th>م3 (تيسير)</th>
                    <th>المتوسط</th>
                    <th>الحالة</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  ${state.workshopEvals.length ? state.workshopEvals.slice().reverse().map(ev => `
                    <tr>
                      <td><b>${esc(ev.wsTitle)}</b><br><span class="muted mono" style="font-size:11px;">${esc(ev.wsId)} • ${esc(ev.wsDate)}</span></td>
                      <td>${esc(ev.evaluatorName)}<br><span class="muted" style="font-size:11px;">${esc(String(ev.submittedAt || '').slice(0, 16).replace('T', ' '))}</span></td>
                      <td>${esc(ev.sec1Avg)}</td>
                      <td>${esc(ev.sec2Avg)}</td>
                      <td>${esc(ev.sec3Avg)}</td>
                      <td><span class="badge b-gold">${esc(ev.overallAvg)} / 5</span></td>
                      <td><span class="badge ${ev.status === 'APPROVED' ? 'b-ok' : 'b-warn'}">${esc(ev.status)}</span></td>
                      <td>
                        <div style="display:flex;gap:5px;flex-wrap:wrap;">
                          <button class="btn btn-outline btn-sm" onclick="PM.pages.workshop_eval.viewEval('${esc(ev.evalId)}')">👁️</button>
                          ${canReview ? `<button class="btn btn-blue btn-sm" onclick="PM.pages.workshop_eval.loadForEdit('${esc(ev.evalId)}')">✏️</button>` : ''}
                          ${u.role === 'FOUNDER' ? `<button class="btn btn-danger btn-sm" onclick="PM.pages.workshop_eval.deleteEval('${esc(ev.evalId)}')">🗑️</button>` : ''}
                        </div>
                      </td>
                    </tr>`).join('') : '<tr><td colspan="8" style="text-align:center;padding:24px;" class="muted">لا توجد استمارات تقييم مرفوعة بعد.</td></tr>'}
                </tbody>
              </table>
            </div>
          `}
        </div>
      `;
    },
    switchSub(t) {
      subTab = t;
      PM.navigate('workshop_eval');
    },
    onPickWorkshop() {
      const wsId = document.getElementById('we-ws-id')?.value;
      const w = state.workshops.find(x => String(x.wsId) === String(wsId));
      if (!w) return;
      document.getElementById('we-ws-title').value = w.title || '';
      document.getElementById('we-ws-date').value = w.date || '';
      document.getElementById('we-trainer').value = w.trainerName + (w.coTrainerName ? ' و ' + w.coTrainerName : '');
      document.getElementById('we-facilitator').value = PM.getUserName(w.facilitatorUid);
    },
    setScore(qId, score) {
      draftScores[qId] = Object.assign({}, draftScores[qId] || {}, { score: score });
      const grp = document.getElementById('stars-' + qId);
      if (grp) {
        Array.from(grp.children).forEach((btn, i) => {
          const n = i + 1;
          btn.className = 'star-btn' + (n === score ? (score < 4 ? ' low-selected' : ' selected') : '');
        });
      }
      const nw = document.getElementById('note-wrap-' + qId);
      const ni = document.getElementById('note-inp-' + qId);
      if (nw) nw.classList.toggle('hidden', score >= 4 && !(ni && ni.value));
      if (ni) {
        ni.style.borderColor = score < 4 ? 'var(--err)' : '';
        ni.placeholder = score < 4 ? '⚠️ تبرير إلزامي: لماذا كان التقييم أقل من 4 نجوم؟' : 'ملاحظة إضافية...';
      }
      const av = calcLiveAvgs();
      const s1 = document.getElementById('we-avg-s1'); if (s1) s1.textContent = av.s1;
      const s2 = document.getElementById('we-avg-s2'); if (s2) s2.textContent = av.s2;
      const s3 = document.getElementById('we-avg-s3'); if (s3) s3.textContent = av.s3;
      const al = document.getElementById('we-avg-all'); if (al) al.textContent = av.all;
    },
    setNote(qId, val) {
      draftScores[qId] = Object.assign({}, draftScores[qId] || {}, { note: val });
    },
    setOpen(qId, val) {
      draftOpen[qId] = val;
    },
    resetForm() {
      editingEvalId = '';
      draftScores = {};
      draftOpen = {};
      subTab = 'form';
      PM.navigate('workshop_eval');
    },
    loadForEdit(evalId) {
      const ev = state.workshopEvals.find(x => String(x.evalId) === String(evalId));
      if (!ev) return;
      editingEvalId = ev.evalId;
      draftScores = safeParse(ev.scoresJson, {});
      draftOpen = safeParse(ev.openJson, {});
      subTab = 'form';
      PM.navigate('workshop_eval');
    },
    viewEval(evalId) {
      const ev = state.workshopEvals.find(x => String(x.evalId) === String(evalId));
      if (!ev) return;
      const sc = safeParse(ev.scoresJson, {});
      const op = safeParse(ev.openJson, {});
      const rows = (state.evalQuestions || []).filter(q => secKey(q.section) !== 'OPEN').map(q => {
        const item = sc[q.id] || {};
        const val = typeof item === 'object' ? item.score : item;
        const note = typeof item === 'object' ? item.note : '';
        return `<tr>
          <td class="mono">${esc(q.id)}</td>
          <td>${esc(q.text)}${note ? `<div style="color:#fca5a5;font-size:11.5px;margin-top:3px;">التبرير: ${esc(note)}</div>` : ''}</td>
          <td><b>${esc(val || '—')}</b> / 5</td>
        </tr>`;
      }).join('');
      const openHtml = (state.evalQuestions || []).filter(q => secKey(q.section) === 'OPEN').map(q =>
        `<div style="margin-bottom:8px;"><b>${esc(q.text)}</b><div class="muted">${esc(op[q.id] || 'لا يوجد')}</div></div>`
      ).join('');

      PM.openModal(`
        <h3 class="card-title">📋 تفاصيل التقييم: ${esc(ev.wsTitle)}</h3>
        <div class="muted" style="margin-bottom:10px;">المقيّم: <b>${esc(ev.evaluatorName)}</b> | المتوسط العام: <b class="gold-text">${esc(ev.overallAvg)}/5</b></div>
        <div class="table-wrap" style="margin-bottom:12px;"><table><thead><tr><th>#</th><th>المعيار والتبرير</th><th>التقييم</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="card" style="background:rgba(11,4,22,0.7);margin-bottom:12px;">${openHtml}</div>
        ${ev.headMeComment ? `<div class="badge b-info" style="width:100%;padding:10px;margin-bottom:10px;">تعليق رئاسة التقييم: ${esc(ev.headMeComment)}</div>` : ''}
        <div style="text-align:left;"><button class="btn btn-gold" onclick="PM.closeModal()">إغلاق</button></div>
      `);
    },
    async submitForm(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-we-submit');
      btn.disabled = true;

      const payload = {
        evalId: editingEvalId || undefined,
        wsId: document.getElementById('we-ws-id')?.value || '',
        wsTitle: document.getElementById('we-ws-title').value.trim(),
        wsDate: document.getElementById('we-ws-date').value,
        trainerName: document.getElementById('we-trainer').value.trim(),
        facilitatorName: document.getElementById('we-facilitator').value.trim(),
        location: document.getElementById('we-location').value.trim(),
        workshopType: document.getElementById('we-type').value.trim(),
        specialActivities: document.getElementById('we-activities').value.trim(),
        qSystemId: document.getElementById('we-qid').value.trim(),
        scores: draftScores,
        open: draftOpen
      };

      const stEl = document.getElementById('we-rev-status');
      const hcEl = document.getElementById('we-head-comment');
      if (stEl) payload.status = stEl.value;
      if (hcEl) payload.headMeComment = hcEl.value.trim();

      try {
        const res = await api('submitWorkshopEval', payload);
        if (res.evaluation) {
          const idx = state.workshopEvals.findIndex(x => String(x.evalId) === String(res.evaluation.evalId));
          if (idx !== -1) state.workshopEvals[idx] = res.evaluation;
          else state.workshopEvals.push(res.evaluation);
        }
        toast(editingEvalId ? 'تم تحديث واعتماد التقييم بنجاح ✅' : 'تم حفظ تقييم الورشة بنجاح (المتوسط: ' + res.overallAvg + '/5) ✅', 'ok');
        editingEvalId = '';
        draftScores = {};
        draftOpen = {};
        subTab = 'list';
        PM.navigate('workshop_eval');
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
      }
    },
    async deleteEval(evalId) {
      if (!confirm('حذف استمارة التقييم هذه نهائياً؟')) return;
      try {
        await api('deleteWorkshopEval', { evalId: evalId });
        state.workshopEvals = state.workshopEvals.filter(x => String(x.evalId) !== String(evalId));
        toast('تم حذف التقييم.', 'info');
        PM.navigate('workshop_eval');
      } catch (err) { toast(err.message, 'err'); }
    }
  });
})();