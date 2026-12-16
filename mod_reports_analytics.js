// ============================================================================
// PARAMIND OS v5.0.0 — mod_reports_analytics.js
// المهمة: التقارير الـ 3، استحضار المؤرشف، Micro-AI v5.0، ومؤشرات المسارات الـ 5
// ============================================================================

(function () {
  const { esc, toast, api, state, flags, isDemo, parseExcelFile, openPrintableReport } = window.PM;

  let repTab = 'analytics'; // 'audience' | 'me_agg' | 'ai_exec' | 'analytics' | 'archive'
  let workshops = [];
  let selectedWsId = '';
  let attRawRows = [];
  let attHeaders = [];
  let attParsed = null;
  let meEvalsForWs = [];
  let aiRes = null;
  let analyticsData = null;
  let archiveReports = [];
  let anaYear = '';
  let anaQuarter = 'ALL';

  function getWs() {
    if (!selectedWsId && workshops.length) selectedWsId = workshops[0].wsId;
    return workshops.find(w => w.wsId === selectedWsId) || null;
  }

  function safeJson(v, fb) {
    if (typeof v === 'object' && v !== null) return v;
    try { return JSON.parse(String(v || '')); } catch (e) { return fb; }
  }

  function cleanEmailTok(raw) {
    const s = String(raw || '').trim().toLowerCase().replace(/\s+/g, '');
    if (['', '-', '--', '..', '...', '—', 'بدون', 'لا يوجد', 'لايوجد', 'none', 'n/a', 'null'].includes(s) || s.indexOf('@') === -1 || s.indexOf('.') === -1) return '';
    return s;
  }

  function isTestResp(n, em, op) {
    const toks = ['تجربة', 'تجربه', 'تست', 'test', 'testing', 'اختبار'];
    return [n, em, op].map(x => String(x || '').trim().toLowerCase()).some(f => toks.some(t => f === t || f.startsWith(t + ' ')));
  }

  function isNumCol(h) {
    if (!h || !attRawRows.length) return false;
    let c = 0, num = 0;
    for (let i = 0; i < Math.min(12, attRawRows.length); i++) {
      const v = String(attRawRows[i][h] || '').trim(); if (!v) continue; c++;
      const n = Number(v); if (!isNaN(n) && n >= 1 && n <= 5) num++;
    }
    return c > 0 && (num / c) >= 0.6;
  }

  PM.registerPage('reports_analytics', {
    title: 'التقارير، Micro-AI والمؤشرات',
    icon: '📊',
    render() {
      const f = flags();
      const canEditReps = f.isFounder || f.canReviewWorkshopEval;
      if (isDemo()) repTab = 'analytics';
      else if (!canEditReps && repTab === 'audience') repTab = 'analytics';

      const ws = getWs();
      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">📊 مركز التقارير، ذكاء PARAMIND Micro-AI والمؤشرات</h2>
              <div class="muted">توليد 3 تقارير PDF معتمدة، استحضار المؤرشف، تحليل محلي فوري، ومقارنة المسارات الـ 5 وتطور المدربين.</div>
            </div>
            ${!isDemo() ? `
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-width:240px;">
                <select onchange="PM.pages.reports_analytics.pickWs(this.value)">
                  ${workshops.map(w => `<option value="${esc(w.wsId)}" ${ws && w.wsId === ws.wsId ? 'selected' : ''}>${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}
                </select>
                ${canEditReps ? `<button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.reports_analytics.fetchArchivedForWs()">📥 استحضار المؤرشف</button>` : ''}
              </div>
            ` : ''}
          </div>

          <div class="tabs-bar">
            <button type="button" class="tab-btn ${repTab === 'analytics' ? 'active' : ''}" onclick="PM.pages.reports_analytics.setTab('analytics')">📈 المؤشرات والمدربين</button>
            ${canEditReps ? `
              <button type="button" class="tab-btn ${repTab === 'audience' ? 'active' : ''}" onclick="PM.pages.reports_analytics.setTab('audience')">1️⃣ تقرير الحضور المستقل</button>
              <button type="button" class="tab-btn ${repTab === 'me_agg' ? 'active' : ''}" onclick="PM.pages.reports_analytics.setTab('me_agg')">2️⃣ تقرير M&E المجمّع</button>
            ` : ''}
            ${!isDemo() ? `
              <button type="button" class="tab-btn ${repTab === 'ai_exec' ? 'active' : ''}" onclick="PM.pages.reports_analytics.setTab('ai_exec')">3️⃣ التقرير الذكي Micro-AI</button>
              <button type="button" class="tab-btn ${repTab === 'archive' ? 'active' : ''}" onclick="PM.pages.reports_analytics.setTab('archive')">📚 الأرشيف</button>
            ` : ''}
          </div>

          <div id="rep-body">${this.renderBody(ws)}</div>
        </div>`;
    },
    async onMount() {
      if (!workshops.length && !isDemo()) {
        try { const r = await api('listWorkshops', { sortOrder: 'DESC' }); workshops = r.workshops || []; } catch (e) {}
      }
      await this.loadTab();
    },
    setTab(t) { repTab = t; PM.navigate('reports_analytics'); },
    pickWs(id) { selectedWsId = id; meEvalsForWs = []; aiRes = null; this.loadTab(); },
    async loadTab() {
      const ws = getWs();
      try {
        if (repTab === 'analytics') analyticsData = await api('getAnalyticsDashboard', { year: anaYear, quarter: anaQuarter });
        else if (repTab === 'me_agg' && ws) { const r = await api('getWorkshopEvals', { wsId: ws.wsId }); meEvalsForWs = r.evaluations || []; }
        else if (repTab === 'archive') { const r = await api('getArchivedWorkshopData', { wsId: 'ALL' }); archiveReports = r.reports || []; }
        else if (repTab === 'ai_exec' && ws && !meEvalsForWs.length) { const r = await api('getWorkshopEvals', { wsId: ws.wsId }); meEvalsForWs = r.evaluations || []; }
      } catch (e) {}
      const b = document.getElementById('rep-body'); if (b) b.innerHTML = this.renderBody(getWs());
    },
    renderBody(ws) {
      if (repTab === 'analytics') return this.renderAnalytics();
      if (repTab === 'audience') return this.renderAudience(ws);
      if (repTab === 'me_agg') return this.renderMeAgg(ws);
      if (repTab === 'ai_exec') return this.renderAi(ws);
      return this.renderArchive();
    },
    async fetchArchivedForWs() {
      const ws = getWs(); if (!ws) return;
      try {
        const res = await api('getArchivedWorkshopData', { wsId: ws.wsId });
        let loaded = false;
        const audRep = (res.allReports || []).find(r => r.reportType === 'AUDIENCE_PDF') || res.latestReport;
        if (audRep) {
          const sum = safeJson(audRep.attendanceSummaryJson, null);
          if (sum && sum.attendees) { attParsed = sum; loaded = true; }
        }
        if (!loaded && res.attendanceRows && res.attendanceRows.length) {
          attParsed = {
            rawTotal: res.attendanceRows.length, uniqueCount: res.attendanceRows.length,
            nahnoCount: res.attendanceRows.filter(x => x.nahnoRegistered === true || String(x.nahnoRegistered).toUpperCase() === 'TRUE').length,
            nahnoPct: 0, genAvg: ws.audienceAvg || 0, styleAvg: ws.audienceAvg || 0, orgAvg: ws.audienceAvg || 0, overallAvg: ws.audienceAvg || 0,
            attendees: res.attendanceRows.map(x => ({ name: x.participantName, email: x.email, phone: x.phone, nahno: x.nahnoRegistered ? 'نعم' : 'لا', code: '', gen: '', style: '', org: '', opinion: x.matchStatus })),
            qualitative: []
          };
          attParsed.nahnoPct = attParsed.uniqueCount ? Number(((attParsed.nahnoCount / attParsed.uniqueCount) * 100).toFixed(1)) : 0;
          loaded = true;
        }
        if (res.latestReport && res.latestReport.microAi) { aiRes = res.latestReport; }
        toast(loaded ? 'تم استحضار بيانات الحضور والتقارير المؤرشفة للورشة ✅' : 'لا توجد بيانات حضور مؤرشفة لهذه الورشة بعد.', loaded ? 'ok' : 'info');
        this.loadTab();
      } catch (e) { toast(e.message, 'err'); }
    },

    // -------- 1. لوحة المؤشرات السنوية والربعية --------
    renderAnalytics() {
      if (!analyticsData) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const a = analyticsData;
      return `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;align-items:center;">
          <select style="max-width:140px;" onchange="PM.pages.reports_analytics.setAnaFilter(this.value, '${esc(anaQuarter)}')">
            <option value="">كل السنوات</option><option value="2026" ${anaYear === '2026' ? 'selected' : ''}>2026</option><option value="2027" ${anaYear === '2027' ? 'selected' : ''}>2027</option>
          </select>
          <select style="max-width:150px;" onchange="PM.pages.reports_analytics.setAnaFilter('${esc(anaYear)}', this.value)">
            <option value="ALL" ${anaQuarter === 'ALL' ? 'selected' : ''}>كل الأرباع</option>
            <option value="Q1" ${anaQuarter === 'Q1' ? 'selected' : ''}>الربع الأول (Q1)</option>
            <option value="Q2" ${anaQuarter === 'Q2' ? 'selected' : ''}>الربع الثاني (Q2)</option>
            <option value="Q3" ${anaQuarter === 'Q3' ? 'selected' : ''}>الربع الثالث (Q3)</option>
            <option value="Q4" ${anaQuarter === 'Q4' ? 'selected' : ''}>الربع الرابع (Q4)</option>
          </select>
          <span class="badge b-gold">إجمالي الورش المنفّذة: ${a.totalCompletedWorkshops}</span>
        </div>

        <h3 class="card-title" style="margin-bottom:10px;">🧭 مقارنة أداء المسارات الخمسة المعتمدة</h3>
        <div class="table-wrap" style="margin-bottom:16px;"><table>
          <thead><tr><th>المسار</th><th>الورش</th><th>الحضور</th><th>ساعات نحنُ</th><th>تقييم الجمهور</th><th>تقييم M&E</th></tr></thead>
          <tbody>
            ${(a.trackComparison || []).map(t => `
              <tr>
                <td><span class="badge b-gold">${esc(t.track)}</span></td>
                <td><b>${t.workshopsCount}</b></td>
                <td>${t.totalAttendees}</td>
                <td class="gold-text"><b>${t.nahnoTotalHours} س</b></td>
                <td>${t.audienceAvg || '—'}</td>
                <td>${t.meAvg || '—'}</td>
              </tr>`).join('')}
          </tbody>
        </table></div>

        <div class="grid-2">
          <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <h3 class="card-title" style="margin-bottom:10px;">📈 منحنى تطور أداء المدربين</h3>
            ${(a.trainerProgression || []).length ? a.trainerProgression.map(tr => `
              <div style="padding:10px;border:1px solid var(--border-soft);border-radius:10px;margin-bottom:8px;">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
                  <b>${esc(tr.trainerName)}</b>
                  <span class="badge ${tr.scoreDelta > 0 ? 'b-ok' : (tr.scoreDelta < 0 ? 'b-err' : 'b-info')}">${esc(tr.trendLabelAr)} (${tr.scoreDelta > 0 ? '+' : ''}${tr.scoreDelta})</span>
                </div>
                <div class="muted" style="font-size:11.5px;margin-top:4px;">الورش: ${tr.workshopsDelivered} • المسار الزمني: ${tr.timeline.map(x => `${x.wsDate} (${x.meAvg || x.audienceAvg || '—'})`).join(' ← ')}</div>
              </div>`).join('') : '<p class="muted">لا توجد ورش مكتملة كافية بعد.</p>'}
          </div>

          <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <h3 class="card-title" style="margin-bottom:10px;">💡 أكثر المواضيع المقترحة تكراراً</h3>
            ${(a.topSuggestedTopics || []).length ? `<ul style="padding-right:18px;font-size:13px;line-height:1.9;">${a.topSuggestedTopics.map(tp => `<li><b>${esc(tp.topic)}</b> <span class="badge b-gold">${tp.count}</span></li>`).join('')}</ul>` : '<p class="muted">تُستخلص تلقائياً عند حفظ التقارير الذكية للورش.</p>'}
          </div>
        </div>
      `;
    },
    setAnaFilter(y, q) { anaYear = y; anaQuarter = q; this.loadTab(); },

    // -------- 2. تقرير الحضور والجمهور --------
    renderAudience(ws) {
      const p = attParsed;
      return `
        <div class="dropzone" onclick="document.getElementById('att-f').click()">
          <input type="file" id="att-f" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" class="hidden" onchange="PM.pages.reports_analytics.onAttFile(event)" />
          <div style="font-size:24px;">📥</div>
          <strong>استيراد شيت الحضور وتقييم الجمهور (Excel / CSV) أو استحضاره من الأرشيف</strong>
        </div>
        ${attHeaders.length ? `
          <div class="grid-4" style="margin-top:10px;gap:8px;">
            ${this.cSel('ac-n', 'الاسم', ['الاسم', 'name'], false)}
            ${this.cSel('ac-e', 'البريد', ['بريد', 'ايميل', 'email'], false)}
            ${this.cSel('ac-p', 'الهاتف', ['هاتف', 'جوال', 'phone'], false)}
            ${this.cSel('ac-nh', 'مسجل نحنُ', ['مسجل', 'نحن', 'nahno'], false)}
            ${this.cSel('ac-g', 'العام (1-5)', ['عام', 'overall', '6.'], true)}
            ${this.cSel('ac-s', 'الأسلوب (1-5)', ['اسلوب', 'أسلوب', 'style', '7.'], true)}
            ${this.cSel('ac-o', 'التنظيم (1-5)', ['تنظيم', 'org', '9.'], true)}
            ${this.cSel('ac-op', 'رأيك بالمدرب', ['رأيك', 'opinion', '8.'], false)}
          </div>
          <div style="margin-top:8px;"><button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.reports_analytics.reparseAtt()">🔄 إعادة الفرز</button></div>
        ` : ''}
        ${p ? `
          <div class="grid-4" style="margin:12px 0;">
            <div class="kpi-box"><div><div class="kpi-lbl">الفريدون / الاستجابات</div><div class="kpi-num">${p.uniqueCount}/${p.rawTotal}</div></div></div>
            <div class="kpi-box"><div><div class="kpi-lbl">نسبة نحنُ</div><div class="kpi-num">${p.nahnoPct}%</div></div></div>
            <div class="kpi-box"><div><div class="kpi-lbl">متوسط الجمهور</div><div class="kpi-num">${p.overallAvg}</div></div><span class="badge b-gold">/ 5</span></div>
            <div class="kpi-box"><div><div class="kpi-lbl">عام | أسلوب | تنظيم</div><div style="font-weight:800;font-size:13px;color:var(--gold-light);">${p.genAvg} | ${p.styleAvg} | ${p.orgAvg}</div></div></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.reports_analytics.printAudPdf()">🖨️ إصدار PDF الحضور (بتوقيع المؤسسَين)</button>
            <button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.reports_analytics.saveRep('AUDIENCE_PDF')">💾 حفظ وأرشفة باسم الورشة</button>
          </div>
          <div class="table-wrap" style="max-height:300px;overflow-y:auto;"><table><thead><tr><th>#</th><th>الاسم</th><th>البريد</th><th>الهاتف</th><th>نحنُ</th><th>التقييم</th><th>الرأي</th></tr></thead><tbody>
            ${p.attendees.slice(0, 60).map((a, i) => `<tr><td>${i + 1}</td><td><b>${esc(a.name)}</b></td><td dir="ltr">${esc(a.email || '—')}</td><td dir="ltr">${esc(a.phone || '—')}</td><td>${esc(a.nahno)}</td><td>${a.gen || '-'} / ${a.style || '-'} / ${a.org || '-'}</td><td>${esc(a.opinion)}</td></tr>`).join('')}
          </tbody></table></div>
        ` : ''}
      `;
    },
    cSel(id, lbl, hints, reqNum) {
      let m = '';
      for (const h of attHeaders) {
        if (hints.some(k => h.toLowerCase().includes(k))) {
          if (reqNum && !isNumCol(h)) continue;
          if (!reqNum && id === 'ac-op' && isNumCol(h)) continue;
          m = h; break;
        }
      }
      return `<div class="field" style="margin:0;"><label style="font-size:11px;">${lbl}</label><select id="${id}" style="padding:6px;font-size:11.5px;"><option value="">-- غير محدد --</option>${attHeaders.map(h => `<option value="${esc(h)}" ${h === m ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>`;
    },
    onAttFile(evt) {
      const f = evt.target.files[0]; if (!f) return;
      parseExcelFile(f, (err, rows) => {
        if (err || !rows.length) { toast(err ? err.message : 'الملف فارغ.', 'warn'); return; }
        attRawRows = rows; attHeaders = Object.keys(rows[0]);
        PM.navigate('reports_analytics');
        setTimeout(() => this.reparseAtt(), 60);
      });
    },
    reparseAtt() {
      if (!attRawRows.length) return;
      const g = id => document.getElementById(id)?.value || '';
      const cN = g('ac-n'), cE = g('ac-e'), cP = g('ac-p'), cNh = g('ac-nh'), cG = g('ac-g'), cS = g('ac-s'), cO = g('ac-o'), cOp = g('ac-op');
      const seen = {}, attendees = [], gs = [], ss = [], os = [];
      let nhCnt = 0, skip = 0;

      attRawRows.forEach((r, idx) => {
        const name = String(cN ? (r[cN] || '') : '').trim();
        const rawEm = String(cE ? (r[cE] || '') : '').trim();
        const rawPh = String(cP ? (r[cP] || '') : '').trim();
        const op = String(cOp ? (r[cOp] || '') : '').trim();
        if (isTestResp(name, rawEm, op)) { skip++; return; }

        const em = cleanEmailTok(rawEm);
        const ph = rawPh.replace(/\D/g, '').length >= 7 ? rawPh.replace(/\D/g, '') : '';
        const key = em ? ('E:' + em) : (ph ? ('P:' + ph) : ('N:' + name.toLowerCase()));
        if (seen[key]) return; seen[key] = true;

        const nh = String(cNh ? (r[cNh] || '') : '').trim();
        if (nh.includes('نعم') || nh.toLowerCase() === 'yes') nhCnt++;
        const vG = Number(cG ? r[cG] : 0); if (vG >= 1 && vG <= 5) gs.push(vG);
        const vS = Number(cS ? r[cS] : 0); if (vS >= 1 && vS <= 5) ss.push(vS);
        const vO = Number(cO ? r[cO] : 0); if (vO >= 1 && vO <= 5) os.push(vO);

        attendees.push({ name: name || ('مشارك #' + (idx + 1)), email: em, phone: rawPh, nahno: nh || '—', gen: vG || '', style: vS || '', org: vO || '', opinion: op });
      });

      const avg = a => a.length ? Number((a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)) : 0;
      const genAvg = avg(gs), styleAvg = avg(ss), orgAvg = avg(os);
      const valids = [genAvg, styleAvg, orgAvg].filter(x => x > 0);
      attParsed = {
        rawTotal: attRawRows.length - skip, uniqueCount: attendees.length, nahnoCount: nhCnt,
        nahnoPct: attendees.length ? Number(((nhCnt / attendees.length) * 100).toFixed(1)) : 0,
        genAvg, styleAvg, orgAvg, overallAvg: avg(valids), attendees
      };
      toast('تم فرز ' + attendees.length + ' مشاركاً ✅', 'ok');
      const b = document.getElementById('rep-body'); if (b) b.innerHTML = this.renderAudience(getWs());
    },
    printAudPdf(ovWs, ovP) {
      const ws = ovWs || getWs(), p = ovP || attParsed; if (!p) return;
      openPrintableReport({
        title: 'تقرير الحضور وتقييم الجمهور: ' + (ws ? ws.title : ''),
        subtitle: 'وثيقة توثيق بيانات الحضور والآراء الرقمية والنوعية',
        signatureMode: 'FOUNDERS_ONLY',
        metaPairs: [['الورشة', ws ? ws.wsId : '—'], ['التاريخ', ws ? ws.wsDate : '—'], ['المدرب', ws ? ws.trainerName : '—'], ['الحضور الفريد', p.uniqueCount], ['نسبة نحنُ', p.nahnoPct + '%'], ['الرضا العام', p.overallAvg + '/5']],
        bodyHtml: `<table><thead><tr><th>#</th><th>الاسم</th><th>البريد</th><th>الهاتف</th><th>نحنُ</th><th>عام</th><th>أسلوب</th><th>تنظيم</th><th>الرأي</th></tr></thead><tbody>
          ${(p.attendees || []).map((a, i) => `<tr><td>${i + 1}</td><td><b>${esc(a.name)}</b></td><td dir="ltr">${esc(a.email || '—')}</td><td dir="ltr">${esc(a.phone || '—')}</td><td>${esc(a.nahno)}</td><td>${a.gen || '-'}</td><td>${a.style || '-'}</td><td>${a.org || '-'}</td><td>${esc(a.opinion)}</td></tr>`).join('')}
        </tbody></table>`
      });
    },

    // -------- 3. تقرير M&E المجمّع --------
    renderMeAgg(ws) {
      if (!meEvalsForWs.length) return '<p class="muted">لا توجد استمارات M&E مرفوعة للورشة المختارة.</p>';
      const avg = (meEvalsForWs.reduce((a, b) => a + Number(b.overallAvg || 0), 0) / meEvalsForWs.length).toFixed(2);
      return `
        <div class="grid-3" style="margin-bottom:12px;">
          <div class="kpi-box"><div><div class="kpi-lbl">عدد الاستمارات</div><div class="kpi-num">${meEvalsForWs.length}</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">المتوسط العام M&E</div><div class="kpi-num">${avg}</div></div><span class="badge b-gold">/ 5</span></div>
          <div class="kpi-box"><div><div class="kpi-lbl">الاعتماد</div><div style="font-size:12px;font-weight:800;color:var(--gold-light);">التوقيع الثلاثي (المؤسسان + رئاسة M&E)</div></div></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.reports_analytics.printMePdf()">🖨️ إصدار PDF تقييم M&E الرسمي</button>
          <button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.reports_analytics.saveRep('ME_PDF')">💾 حفظ في الأرشيف</button>
        </div>
        <div class="table-wrap"><table><thead><tr><th>#</th><th>المقيّم</th><th>م1</th><th>م2</th><th>م3</th><th>المتوسط</th></tr></thead><tbody>
          ${meEvalsForWs.map((e, i) => `<tr><td>م${i + 1}</td><td><b>${esc(e.evaluatorName)}</b></td><td>${e.sec1Avg}</td><td>${e.sec2Avg}</td><td>${e.sec3Avg}</td><td><span class="badge b-gold">${e.overallAvg}</span></td></tr>`).join('')}
        </tbody></table></div>`;
    },
    printMePdf(ovWs, ovEvals) {
      const ws = ovWs || getWs(), evs = ovEvals || meEvalsForWs; if (!evs.length) return;
      const avg = (evs.reduce((a, b) => a + Number(b.overallAvg || 0), 0) / evs.length).toFixed(2);
      openPrintableReport({
        title: 'التقرير الرسمي لتقييم الورشة التدريبية (M&E): ' + (ws ? ws.title : ''),
        subtitle: 'تفريغ استمارات الجودة (23+4 معياراً) وملاحظات فريق التقييم',
        signatureMode: 'TRI_ME',
        metaPairs: [['رمز الورشة', ws ? ws.wsId : '—'], ['التاريخ', ws ? ws.wsDate : '—'], ['المدرب', ws ? ws.trainerName : '—'], ['الاستمارات', evs.length], ['المتوسط', avg + '/5']],
        bodyHtml: `<table><thead><tr><th>#</th><th>المقيّم</th><th>م1 (المحتوى)</th><th>م2 (المدرب)</th><th>م3 (التيسير)</th><th>المتوسط</th><th>ملاحظة الرئاسة</th></tr></thead><tbody>
          ${evs.map((e, i) => `<tr><td>م${i + 1}</td><td><b>${esc(e.evaluatorName)}</b></td><td>${e.sec1Avg}</td><td>${e.sec2Avg}</td><td>${e.sec3Avg}</td><td><b>${e.overallAvg}</b></td><td>${esc(e.headMeComment || '—')}</td></tr>`).join('')}
        </tbody></table>`
      });
    },

    // -------- 4. التقرير الذكي Micro-AI v5.0 + Gemini --------
    renderAi(ws) {
      return `
        <div class="card" style="background:rgba(11,4,22,0.55);">
          <div style="font-weight:800;color:var(--gold-light);margin-bottom:8px;">محرك الذكاء الاصطناعي المحلي السريع (PARAMIND Micro-AI v5.0) للورشة: ${esc(ws ? ws.title : '')}</div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:12px;">
            <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" id="ai-gem" /> <span>تحسين الصياغة عبر Gemini (اختياري — إذا تعذّر يعتمد المحرك المحلي تلقائياً)</span></label>
            <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" id="ai-share" /> <span>مشاركة التقرير مع مدرب الورشة</span></label>
            <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" id="ai-save" checked /> <span>حفظ في الأرشيف تلقائياً</span></label>
          </div>
          <button type="button" id="btn-run-micro" class="btn btn-gold" onclick="PM.pages.reports_analytics.runMicroAi()">🧠 تشغيل التحليل الذكي الآن</button>
        </div>
        ${aiRes ? this.renderAiOutput(ws, aiRes) : ''}
      `;
    },
    renderAiOutput(ws, r) {
      const s = r.structured || (r.microAi && r.microAi.structured) || {};
      return `
        <div class="card" style="border-color:var(--gold);margin-top:12px;">
          <div class="card-header">
            <h3 class="card-title">🧠 نتيجة التحليل التنفيذي ${r.usedGemini ? '(Micro-AI + Gemini)' : '(PARAMIND Micro-AI v5.0)'}</h3>
            <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.reports_analytics.printAiPdf()">🖨️ طباعة PDF التنفيذي</button>
          </div>
          <p><b class="gold-text">🔍 تدقيق البيانات:</b> ${esc(s.auditFindings || '')}</p>
          <p><b class="gold-text">⚖️ التحليل المقارن:</b> ${esc(s.comparativeAnalysis || '')}</p>
          <p><b class="gold-text">💡 الأثر ونقاط القوة:</b></p><ul>${(s.keyImpacts || []).concat(s.strengths || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          <p><b class="gold-text">📌 التوصيات التنفيذية:</b></p><ul>${(s.recommendations || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          <div style="background:rgba(16,185,129,0.14);border:1px solid var(--ok);border-radius:10px;padding:10px;">
            <b style="color:#6ee7b7;">🏛️ القرار التنفيذي:</b> ${esc(s.executiveVerdict || '')}
          </div>
        </div>`;
    },
    async runMicroAi() {
      const ws = getWs(); if (!ws) return;
      const btn = document.getElementById('btn-run-micro'); btn.disabled = true; btn.textContent = '⏳ جارٍ التحليل...';
      try {
        const res = await api('analyzeWorkshopReport', {
          wsId: ws.wsId, wsTitle: ws.title, wsDate: ws.wsDate,
          attendanceCount: attParsed ? attParsed.uniqueCount : ws.attendanceCount,
          uniqueCount: attParsed ? attParsed.uniqueCount : ws.attendanceCount,
          nahnoPct: attParsed ? attParsed.nahnoPct : 0,
          durationHours: ws.durationHours || 2,
          audienceScores: attParsed ? attParsed.attendees.map(a => Number(a.gen || a.style || a.org || 0)).filter(Boolean) : (ws.audienceAvg ? [ws.audienceAvg] : []),
          comments: attParsed ? attParsed.attendees.map(a => a.opinion).filter(Boolean) : [],
          suggestedTopics: [],
          attendanceSummary: attParsed || {},
          useGeminiEnhancer: Boolean(document.getElementById('ai-gem')?.checked),
          sharedWithTrainer: Boolean(document.getElementById('ai-share')?.checked),
          saveToArchive: Boolean(document.getElementById('ai-save')?.checked)
        });
        aiRes = res;
        toast('تم التحليل وإصدار التقرير الذكي بنجاح ⚡', 'ok');
        const b = document.getElementById('rep-body'); if (b) b.innerHTML = this.renderAi(ws);
      } catch (e) { toast(e.message, 'err'); btn.disabled = false; btn.textContent = '🧠 تشغيل التحليل الذكي الآن'; }
    },
    printAiPdf(ovWs, ovRes) {
      const ws = ovWs || getWs(), r = ovRes || aiRes; if (!r) return;
      const s = r.structured || (r.microAi && r.microAi.structured) || {};
      openPrintableReport({
        title: 'التقرير التنفيذي الذكي: ' + (ws ? ws.title : ''),
        subtitle: r.usedGemini ? 'PARAMIND Micro-AI + Gemini' : 'PARAMIND Micro-AI v5.0',
        signatureMode: 'FOUNDERS_ONLY',
        metaPairs: [['الورشة', ws ? ws.wsId : '—'], ['التاريخ', ws ? ws.wsDate : '—'], ['المدرب', ws ? ws.trainerName : '—']],
        bodyHtml: `
          <div class="pm-psec">1. تدقيق البيانات والانحياز</div><p>${esc(s.auditFindings || '')}</p>
          <div class="pm-psec">2. التحليل المقارن</div><p>${esc(s.comparativeAnalysis || '')}</p>
          <div class="pm-psec">3. نقاط القوة ومؤشرات الأثر</div><ul>${(s.keyImpacts || []).concat(s.strengths || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          <div class="pm-psec">4. التوصيات</div><ul>${(s.recommendations || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          <div style="background:#f5f3ff;border:2px solid #7c3aed;border-radius:10px;padding:12px;"><b>القرار التنفيذي:</b> ${esc(s.executiveVerdict || '')}</div>`
      });
    },
    async saveRep(reportType) {
      const ws = getWs(); if (!ws) return;
      const meAvg = meEvalsForWs.length ? Number((meEvalsForWs.reduce((a, b) => a + Number(b.overallAvg || 0), 0) / meEvalsForWs.length).toFixed(2)) : (ws.meAvg || 0);
      try {
        await api('saveWorkshopReport', {
          wsId: ws.wsId, wsTitle: ws.title, wsDate: ws.wsDate, reportType,
          attendanceCount: attParsed ? attParsed.uniqueCount : ws.attendanceCount,
          uniqueCount: attParsed ? attParsed.uniqueCount : ws.attendanceCount,
          nahnoPct: attParsed ? attParsed.nahnoPct : 0,
          audienceAvg: attParsed ? attParsed.overallAvg : ws.audienceAvg,
          meAvg, attendanceSummary: attParsed || {}
        });
        toast('تم حفظ التقرير في الأرشيف بنجاح ✅', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    },
    renderArchive() {
      if (!archiveReports.length) return '<p class="muted">لا توجد تقارير محفوظة متاحة لعرضها.</p>';
      return `<div class="table-wrap"><table><thead><tr><th>النوع</th><th>الورشة</th><th>التاريخ</th><th>الحضور</th><th>الجمهور / M&E</th><th>إجراءات</th></tr></thead><tbody>
        ${archiveReports.map(r => `<tr>
          <td><span class="badge b-gold">${esc(r.reportType)}</span></td>
          <td><b>${esc(r.wsTitle)}</b></td><td>${esc(r.wsDate)}</td><td>${r.uniqueCount}</td><td>${r.audienceAvg} / ${r.meAvg}</td>
          <td>
            <div style="display:flex;gap:4px;">
              <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.reports_analytics.reprint('${esc(r.repId)}')">🖨️</button>
              ${flags().isFounder ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.reports_analytics.delRep('${esc(r.repId)}')">🗑️</button>` : ''}
            </div>
          </td>
        </tr>`).join('')}
      </tbody></table></div>`;
    },
    reprint(repId) {
      const r = archiveReports.find(x => x.repId === repId); if (!r) return;
      const ws = { wsId: r.wsId, title: r.wsTitle, wsDate: r.wsDate, trainerName: '' };
      if (r.reportType === 'AUDIENCE_PDF') this.printAudPdf(ws, safeJson(r.attendanceSummaryJson, {}));
      else this.printAiPdf(ws, { microAi: safeJson(r.microAiJson, {}), gemini: safeJson(r.geminiJson, null), usedGemini: Boolean(r.geminiJson) });
    },
    async delRep(repId) {
      if (!confirm('أرشفة/حذف التقرير؟')) return;
      try { await api('deleteWorkshopReport', { repId }); this.loadTab(); } catch (e) { toast(e.message, 'err'); }
    }
  });
})();