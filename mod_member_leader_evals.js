// ============================================================================
// PARAMIND OS v4.2 — mod_member_leader_evals.js (FIXED & COMPLETE)
// المهمة: التقييم المزدوج المعزول للأعضاء (20/20 + مواقف) وتقييم القادة الشهري
// ============================================================================

(function () {
  const { esc, toast, api, state } = window.PM;

  let activePathTab = ''; // 'EVALUATOR' | 'LEADER'
  let editingId = '';
  let evalScores = { ethics: 5, coop: 5, quality: 5, speed: 5 };
  let searchFilter = '';

  function safeJson(v, fb) {
    if (typeof v === 'object' && v !== null) return v;
    try { return JSON.parse(String(v || '')); } catch (e) { return fb; }
  }

  function isTrueFlag(v) {
    return v === true || String(v || '').trim().toUpperCase() === 'TRUE' || v === 1;
  }

  // ---------------- 1. التقييم المزدوج المعزول للأعضاء ----------------
  PM.registerPage('member_evals', {
    title: 'تقييم الأعضاء المزدوج',
    icon: '👥',
    render() {
      const u = state.currentUser;
      const canEvalPath = u.role === 'FOUNDER' || u.role === 'ME_LEADER' || (u.role === 'ME_EVALUATOR' && isTrueFlag(u.isMemberEvaluator));
      const canLeaderPath = u.role === 'FOUNDER' || u.role === 'LEADER';

      if (!canEvalPath && !canLeaderPath) {
        return `<div class="card"><div class="badge b-err">عذراً، لا تملك صلاحية الوصول إلى نظام تقييم الأعضاء.</div></div>`;
      }

      if (!activePathTab) activePathTab = canEvalPath ? 'EVALUATOR' : 'LEADER';
      if (activePathTab === 'EVALUATOR' && !canEvalPath) activePathTab = 'LEADER';
      if (activePathTab === 'LEADER' && !canLeaderPath) activePathTab = 'EVALUATOR';

      if (!state.memberEvals) state.memberEvals = { evaluatorsPath: [], leadersPath: [] };
      const isLeaderPath = activePathTab === 'LEADER';
      const records = isLeaderPath ? (state.memberEvals.leadersPath || []) : (state.memberEvals.evaluatorsPath || []);

      const curMonth = new Date().toISOString().slice(0, 7);
      const evaluatedThisMonth = new Set(
        records.filter(r => String(r.month) === curMonth).map(r => String(r.targetUid))
      );

      // قائمة الأعضاء المتاحين للتقييم (مع منع تقييم النفس واستبعاد المؤسسين والمدربين)
      const candidates = (state.users || [])
        .filter(m => {
          if (m.uid === u.uid || m.status !== 'ACTIVE' || m.role === 'FOUNDER' || m.role === 'TRAINER') return false;
          if (isLeaderPath && u.role === 'LEADER') {
            return m.department === u.department && m.role !== 'LEADER';
          }
          return true;
        })
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));

      const total20 = Number(evalScores.ethics) + Number(evalScores.coop) + Number(evalScores.quality) + Number(evalScores.speed);

      const q = searchFilter.trim().toLowerCase();
      const filteredRecords = records.slice().reverse().filter(r => {
        if (!q) return true;
        return String(r.targetName || '').toLowerCase().includes(q)
          || String(r.targetUid || '').toLowerCase().includes(q)
          || String(r.targetDept || '').toLowerCase().includes(q)
          || String(r.month || '').toLowerCase().includes(q);
      });

      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">👥 التقييم المزدوج المعزول للأعضاء (من 20)</h2>
              <div class="muted">عزل تام: مسار مقيّمي الأعضاء المختارين (بالتراضي) منفصل كلياً عن مسار قادة الأقسام.</div>
            </div>
            ${u.role === 'FOUNDER' ? `
              <div class="tabs-bar" style="margin:0;border:none;padding:0;">
                <button type="button" class="tab-btn ${activePathTab === 'EVALUATOR' ? 'active' : ''}" onclick="PM.pages.member_evals.setPath('EVALUATOR')">مسار مقيّمي الأعضاء</button>
                <button type="button" class="tab-btn ${activePathTab === 'LEADER' ? 'active' : ''}" onclick="PM.pages.member_evals.setPath('LEADER')">مسار قادة الأقسام</button>
              </div>
            ` : `<span class="badge b-gold">${isLeaderPath ? 'مسار قادة الأقسام' : 'مسار مقيّمي الأعضاء المختارين'}</span>`}
          </div>

          <form onsubmit="PM.pages.member_evals.submitEval(event)">
            <div class="grid-3">
              <div class="field">
                <label>العضو المستهدف *</label>
                <select id="me-target" required>
                  <option value="">-- اختر العضو (${candidates.length}) --</option>
                  ${candidates.map(m => `<option value="${esc(m.uid)}">${esc(m.name)} (${esc(m.department)} - ${esc(m.uid)})${evaluatedThisMonth.has(String(m.uid)) ? ' ✓' : ''}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>الشهر *</label>
                <input type="month" id="me-month" required value="${curMonth}" />
              </div>
              <div class="field">
                <label>الفترة / الأسبوع *</label>
                <select id="me-week">
                  <option value="تقييم شهري">تقييم شهري شامل</option>
                  <option value="الأسبوع 1">الأسبوع 1</option>
                  <option value="الأسبوع 2">الأسبوع 2</option>
                  <option value="الأسبوع 3">الأسبوع 3</option>
                  <option value="الأسبوع 4">الأسبوع 4</option>
                </select>
              </div>
            </div>

            <div class="card" style="background:rgba(11,4,22,0.55);">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <strong style="color:var(--gold-light);">المعايير الأربعة (1 إلى 5 لكل معيار)</strong>
                <span class="badge b-gold" style="font-size:13px;" id="me-total-badge">المجموع: ${total20} / 20</span>
              </div>
              <div class="grid-2">
                ${[
                  ['ethics', '1. الالتزام الأخلاقي والانضباط'],
                  ['coop', '2. التعاون والتفاعل في القروبات'],
                  ['quality', '3. كفاءة وجودة المخرجات'],
                  ['speed', '4. سرعة الاستجابة والالتزام بالوقت']
                ].map(([k, lbl]) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:8px;border-bottom:1px solid var(--border-soft);">
                    <span style="font-size:13px;font-weight:700;">${lbl}</span>
                    <div class="star-group" id="me-stars-${k}">
                      ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="star-btn ${evalScores[k] === n ? 'selected' : ''}" onclick="PM.pages.member_evals.setCrit('${k}', ${n})">${n}</button>`).join('')}
                    </div>
                  </div>`).join('')}
              </div>
            </div>

            <div class="grid-3">
              <div class="field"><label>الموقف الموثق 1 (مع التاريخ)</label><input type="text" id="me-inc-1" placeholder="الموقف والتاريخ..." /></div>
              <div class="field"><label>الموقف الموثق 2 (مع التاريخ)</label><input type="text" id="me-inc-2" placeholder="الموقف والتاريخ..." /></div>
              <div class="field"><label>الموقف الموثق 3 (مع التاريخ)</label><input type="text" id="me-inc-3" placeholder="الموقف والتاريخ..." /></div>
            </div>

            <div class="grid-4">
              <div class="field"><label>ملاحظة الأسبوع 1</label><input type="text" id="me-w1" /></div>
              <div class="field"><label>ملاحظة الأسبوع 2</label><input type="text" id="me-w2" /></div>
              <div class="field"><label>ملاحظة الأسبوع 3</label><input type="text" id="me-w3" /></div>
              <div class="field"><label>ملاحظة الأسبوع 4</label><input type="text" id="me-w4" /></div>
            </div>

            <div class="grid-3">
              <div class="field"><label>ملاحظات عامة</label><input type="text" id="me-notes" /></div>
              <div class="field"><label>التوصيات التطويرية</label><input type="text" id="me-recs" /></div>
              <div class="field">
                <label>القرار النهائي المقترح</label>
                <select id="me-decision">
                  <option value="أداء متميز - توصية بالتكريم/الترقية">أداء متميز - توصية بالتكريم/الترقية</option>
                  <option value="ملتزم ومستمر">ملتزم ومستمر</option>
                  <option value="يحتاج متابعة وتطوير">يحتاج متابعة وتطوير</option>
                  <option value="توصية بلفت نظر / إنذار">توصية بلفت نظر / إنذار</option>
                </select>
              </div>
            </div>

            <div style="text-align:left;">
              <button type="submit" id="btn-me-save" class="btn btn-gold">💾 حفظ واعتماد التقييم (/20)</button>
            </div>
          </form>
        </div>

        <div class="card">
          <div class="card-header">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <h3 class="card-title">📋 سجل التقييمات (${isLeaderPath ? 'مسار القادة' : 'مسار مقيّمي الأعضاء'})</h3>
              <span class="badge b-info">${filteredRecords.length} سجل</span>
            </div>
            <input type="text" style="max-width:230px;padding:6px 10px;" placeholder="🔍 بحث بالاسم أو القسم أو الشهر..." value="${esc(searchFilter)}" oninput="PM.pages.member_evals.onSearch(this.value)" />
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>الشهر / الفترة</th><th>العضو</th><th>القسم</th><th>المقيّم / القائد</th><th>المجموع</th><th>القرار والتوصيات</th><th>إجراءات</th></tr></thead>
              <tbody>
                ${filteredRecords.length ? filteredRecords.map(r => `
                  <tr>
                    <td><b>${esc(r.month)}</b><br><span class="muted" style="font-size:11px;">${esc(r.week)}</span></td>
                    <td><b>${esc(r.targetName)}</b> <span class="muted mono">(${esc(r.targetUid)})</span></td>
                    <td>${esc(r.targetDept)}</td>
                    <td>${esc(isLeaderPath ? r.leaderName : r.evaluatorName)}</td>
                    <td><span class="badge b-gold">${esc(r.score)} / 20</span></td>
                    <td style="font-size:11.5px;"><b>${esc(r.finalDecision || '')}</b><br><span class="muted">${esc(r.recommendations || r.notes || '')}</span></td>
                    <td>
                      <div style="display:flex;gap:5px;">
                        <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.member_evals.viewDetails('${esc(r.evalId)}','${isLeaderPath ? 'LEADER' : 'EVALUATOR'}')">👁️</button>
                        ${u.role === 'FOUNDER' ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.member_evals.deleteRecord('${esc(r.evalId)}','${isLeaderPath ? 'LEADER' : 'EVALUATOR'}')">🗑️</button>` : ''}
                      </div>
                    </td>
                  </tr>`).join('') : '<tr><td colspan="7" style="text-align:center;padding:20px;" class="muted">لا توجد تقييمات مسجلة في هذا المسار بعد.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    },
    setPath(p) {
      activePathTab = p;
      PM.navigate('member_evals');
    },
    onSearch(v) {
      searchFilter = v;
      PM.navigate('member_evals');
    },
    setCrit(k, n) {
      evalScores[k] = n;
      const grp = document.getElementById('me-stars-' + k);
      if (grp) {
        Array.from(grp.children).forEach((b, i) => { b.className = 'star-btn' + (i + 1 === n ? ' selected' : ''); });
      }
      const tot = Number(evalScores.ethics) + Number(evalScores.coop) + Number(evalScores.quality) + Number(evalScores.speed);
      const bdg = document.getElementById('me-total-badge');
      if (bdg) bdg.textContent = 'المجموع: ' + tot + ' / 20';
    },
    viewDetails(evalId, path) {
      const arr = path === 'LEADER' ? (state.memberEvals.leadersPath || []) : (state.memberEvals.evaluatorsPath || []);
      const r = arr.find(x => String(x.evalId) === String(evalId));
      if (!r) return;
      const crit = safeJson(r.criteriaJson, {});
      const wn = crit.weeklyNotes || {};
      PM.openModal(`
        <h3 class="card-title">👤 تفاصيل تقييم العضو: ${esc(r.targetName)}</h3>
        <div class="grid-4" style="margin:10px 0;">
          <div class="kpi-box"><div><div class="kpi-lbl">الالتزام</div><div class="kpi-num">${esc(r.ethics)}/5</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">التعاون</div><div class="kpi-num">${esc(r.coop)}/5</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">الجودة</div><div class="kpi-num">${esc(r.quality)}/5</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">السرعة</div><div class="kpi-num">${esc(r.speed)}/5</div></div></div>
        </div>
        <div class="card" style="background:rgba(11,4,22,0.65);font-size:13px;line-height:1.8;">
          <div><b>المواقف الموثقة:</b> ${esc(r.incident || 'لا يوجد')}</div>
          <div><b>الأسبوع 1:</b> ${esc(wn.w1 || '—')} | <b>الأسبوع 2:</b> ${esc(wn.w2 || '—')}</div>
          <div><b>الأسبوع 3:</b> ${esc(wn.w3 || '—')} | <b>الأسبوع 4:</b> ${esc(wn.w4 || '—')}</div>
          <div><b>ملاحظات عامة:</b> ${esc(r.notes || '—')}</div>
          <div><b>التوصيات:</b> ${esc(r.recommendations || '—')}</div>
          <div><b>القرار النهائي:</b> ${esc(r.finalDecision || '—')}</div>
        </div>
        <div style="text-align:left;"><button type="button" class="btn btn-gold" onclick="PM.closeModal()">إغلاق</button></div>
      `);
    },
    async submitEval(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-me-save');
      if (btn) btn.disabled = true;

      const targetUid = document.getElementById('me-target').value;
      const targetUser = (state.users || []).find(x => String(x.uid) === String(targetUid)) || {};
      const month = document.getElementById('me-month').value;
      const week = document.getElementById('me-week').value;

      const incidentsList = [
        document.getElementById('me-inc-1').value.trim(),
        document.getElementById('me-inc-2').value.trim(),
        document.getElementById('me-inc-3').value.trim()
      ].filter(Boolean);
      const weeklyNotes = {
        w1: document.getElementById('me-w1').value.trim(),
        w2: document.getElementById('me-w2').value.trim(),
        w3: document.getElementById('me-w3').value.trim(),
        w4: document.getElementById('me-w4').value.trim()
      };

      const criteriaObj = {
        ethics: evalScores.ethics,
        coop: evalScores.coop,
        quality: evalScores.quality,
        speed: evalScores.speed,
        incidents: incidentsList,
        weeklyNotes: weeklyNotes
      };

      const payload = {
        evalId: editingId || undefined,
        path: activePathTab,
        targetUid: targetUid,
        month: month,
        week: week,
        ethics: evalScores.ethics,
        coop: evalScores.coop,
        quality: evalScores.quality,
        speed: evalScores.speed,
        incident: incidentsList.join(' | '),
        notes: document.getElementById('me-notes').value.trim(),
        recommendations: document.getElementById('me-recs').value.trim(),
        finalDecision: document.getElementById('me-decision').value,
        criteria: criteriaObj
      };

      try {
        const res = await api('submitMemberEval', payload);
        const rawRec = res.record || res.evaluation || res.eval || res;
        const totalScore = Number(rawRec.score !== undefined ? rawRec.score : (res.score !== undefined ? res.score : (evalScores.ethics + evalScores.coop + evalScores.quality + evalScores.speed)));

        const normalizedRec = Object.assign({
          evalId: rawRec.evalId || ('ME-' + Date.now()),
          targetUid: targetUid,
          targetName: targetUser.name || targetUid,
          targetDept: targetUser.department || '',
          evaluatorName: state.currentUser.name,
          leaderName: state.currentUser.name,
          month: month,
          week: week,
          ethics: evalScores.ethics,
          coop: evalScores.coop,
          quality: evalScores.quality,
          speed: evalScores.speed,
          score: totalScore,
          incident: payload.incident,
          notes: payload.notes,
          recommendations: payload.recommendations,
          finalDecision: payload.finalDecision,
          criteriaJson: JSON.stringify(criteriaObj)
        }, rawRec);

        const targetArr = activePathTab === 'LEADER' ? state.memberEvals.leadersPath : state.memberEvals.evaluatorsPath;
        const existingIdx = targetArr.findIndex(x => String(x.evalId) === String(normalizedRec.evalId));
        if (existingIdx !== -1) targetArr[existingIdx] = normalizedRec;
        else targetArr.push(normalizedRec);

        editingId = '';
        evalScores = { ethics: 5, coop: 5, quality: 5, speed: 5 };
        toast('تم تسجيل التقييم بنجاح (' + totalScore + '/20) ✅', 'ok');
        PM.navigate('member_evals');
      } catch (err) {
        toast(err.message, 'err');
        if (btn) btn.disabled = false;
      }
    },
    async deleteRecord(evalId, path) {
      if (!confirm('حذف هذا التقييم؟')) return;
      try {
        await api('deleteMemberEval', { evalId: evalId, path: path });
        if (path === 'LEADER') state.memberEvals.leadersPath = (state.memberEvals.leadersPath || []).filter(x => String(x.evalId) !== String(evalId));
        else state.memberEvals.evaluatorsPath = (state.memberEvals.evaluatorsPath || []).filter(x => String(x.evalId) !== String(evalId));
        toast('تم حذف التقييم.', 'info');
        PM.navigate('member_evals');
      } catch (err) { toast(err.message, 'err'); }
    }
  });

  // ---------------- 2. تقييم القادة الشهري (/10) ----------------
  PM.registerPage('leader_evals', {
    title: 'تقييم القادة الشهري',
    icon: '👑',
    render() {
      const u = state.currentUser;
      const isFounder = u.role === 'FOUNDER';
      const leaders = (state.users || [])
        .filter(x => x.status === 'ACTIVE' && (x.role === 'LEADER' || x.role === 'ME_LEADER'))
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
      const curMonth = new Date().toISOString().slice(0, 7);
      const list = state.leaderEvals || [];

      return `
        ${isFounder ? `
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">👑 بوابة تقييم القادة الشهري (المؤسسين فقط)</h2>
                <div class="muted">يحدّث التقييم التراكمي للقائد (من 10) مع إمكانية إضافة نقاط مكافأة أو خصم فورية.</div>
              </div>
            </div>
            <form onsubmit="PM.pages.leader_evals.submitLeader(event)">
              <div class="grid-4">
                <div class="field">
                  <label>القائد / النائب *</label>
                  <select id="le-uid" required>
                    <option value="">-- اختر القائد --</option>
                    ${leaders.map(l => `<option value="${esc(l.uid)}">${esc(l.name)} (${esc(l.department)})</option>`).join('')}
                  </select>
                </div>
                <div class="field"><label>الشهر *</label><input type="month" id="le-month" required value="${curMonth}" /></div>
                <div class="field"><label>التقييم الشهري (من 10) *</label><input type="number" id="le-score" min="1" max="10" step="0.5" required value="10" /></div>
                <div class="field"><label>نقاط إضافية / خصم (اختياري)</label><input type="number" id="le-pts" value="0" /></div>
              </div>
              <div class="grid-2">
                <div class="field"><label>السبب والمبرر *</label><input type="text" id="le-reason" required placeholder="التزام عالٍ، إدارة الاجتماعات الدورية..." /></div>
                <div class="field" style="display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;">
                  <label style="display:flex;align-items:center;gap:6px;margin:0 0 10px;"><input type="checkbox" id="le-overwrite" /> <span>استبدال إن وُجد لنفس الشهر</span></label>
                  <button type="submit" id="btn-le-save" class="btn btn-gold" style="margin-bottom:4px;">💾 اعتماد التقييم القيادي</button>
                </div>
              </div>
            </form>
          </div>
        ` : ''}

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📊 سجل التقييمات القيادية الشهرية</h3>
            <span class="badge b-gold">${list.length} سجل</span>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>الشهر</th><th>القائد</th><th>القسم</th><th>التقييم</th><th>نقاط التقييم</th><th>السبب والملاحظات</th>${isFounder ? '<th>حذف</th>' : ''}</tr></thead>
              <tbody>
                ${list.length ? list.slice().reverse().map(e => `
                  <tr style="${String(e.leaderUid) === String(u.uid) ? 'background:rgba(212,175,55,0.08);' : ''}">
                    <td><b>${esc(e.month)}</b></td>
                    <td><b>${esc(e.leaderName)}</b> <span class="muted mono">(${esc(e.leaderUid)})</span></td>
                    <td>${esc(e.department)}</td>
                    <td><span class="badge b-gold">${esc(e.score)} / 10</span></td>
                    <td>${Number(e.actionPoints || 0) !== 0 ? `<span class="badge ${Number(e.actionPoints) > 0 ? 'b-ok' : 'b-err'}">${Number(e.actionPoints) > 0 ? '+' : ''}${esc(e.actionPoints)}</span>` : '—'}</td>
                    <td>${esc(e.notes)}</td>
                    ${isFounder ? `<td><button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.leader_evals.deleteEval('${esc(e.evalId)}')">🗑️</button></td>` : ''}
                  </tr>`).join('') : `<tr><td colspan="${isFounder ? 7 : 6}" style="text-align:center;padding:20px;" class="muted">لا توجد تقييمات قيادية مسجلة.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    },
    async submitLeader(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-le-save');
      if (btn) btn.disabled = true;
      try {
        const res = await api('submitLeaderEval', {
          leaderUid: document.getElementById('le-uid').value,
          month: document.getElementById('le-month').value,
          score: Number(document.getElementById('le-score').value),
          actionPoints: Number(document.getElementById('le-pts').value || 0),
          reason: document.getElementById('le-reason').value.trim(),
          allowOverwrite: Boolean(document.getElementById('le-overwrite')?.checked)
        });
        toast('تم اعتماد تقييم القائد بنجاح (المتوسط التراكمي: ' + res.cumulativeLeaderScore + '/10) 👑', 'ok');
        await PM.syncNow(false);
      } catch (err) {
        toast(err.message, 'err');
        if (btn) btn.disabled = false;
      }
    },
    async deleteEval(evalId) {
      if (!confirm('حذف سجل التقييم القيادي وإعادة حساب المتوسط؟')) return;
      try {
        await api('deleteLeaderEval', { evalId: evalId });
        toast('تم الحذف.', 'info');
        await PM.syncNow(false);
      } catch (err) { toast(err.message, 'err'); }
    }
  });
})();