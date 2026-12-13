// ============================================================================
// PARAMIND OS v4.2 — mod_reports_ai.js (FIXED & COMPLETE)
// المهمة: التقارير الـ 3 (الحضور المستقل، تقييم M&E المجمّع، التنفيذي Gemini AI)
// ============================================================================

(function () {
  const { esc, toast, api, state, openPrintableReport, loadModule } = window.PM;

  let repTab = 'audience';
  let selectedWsId = '';
  let attRawRows = [];
  let attHeaders = [];
  let attColMap = {};      // يحفظ اختيارات المستخدم للأعمدة دون مسحها عند إعادة الفرز
  let attSkipTests = true; // يحفظ حالة خيار استبعاد التجارب
  let attParsed = null;
  let aiResult = null;
  let archiveList = [];
  let archiveSearch = '';
  let isSavingReport = false;

  function stripBidi(s) {
    return String(s || '').replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '');
  }

  function isTrueFlag(v) {
    return v === true || String(v || '').trim().toUpperCase() === 'TRUE' || v === 1;
  }

  function getSelectedWs() {
    const list = state.workshops || [];
    if (!selectedWsId && list.length) selectedWsId = list[0].wsId;
    return list.find(w => String(w.wsId) === String(selectedWsId)) || null;
  }

  function safeJson(v, fb) {
    if (typeof v === 'object' && v !== null) return v;
    try { return JSON.parse(String(v || '')); } catch (e) { return fb; }
  }

  function getWsMeEvals(ws) {
    if (!ws) return [];
    return (state.workshopEvals || []).filter(e =>
      String(e.wsId) === String(ws.wsId) ||
      (e.wsTitle && ws.title && String(e.wsTitle).trim() === String(ws.title).trim())
    );
  }

  function secKey(s) {
    const str = String(s || '');
    if (str === 'SEC1' || str.indexOf('الأول') !== -1) return 'SEC1';
    if (str === 'SEC2' || str.indexOf('الثاني') !== -1) return 'SEC2';
    if (str === 'SEC3' || str.indexOf('الثالث') !== -1) return 'SEC3';
    return 'OPEN';
  }

  function normDigits(str) {
    const ar = '٠١٢٣٤٥٦٧٨٩', fa = '۰۱۲۳۴۵۶۷۸۹';
    return stripBidi(str).replace(/[٠-٩۰-۹]/g, ch => {
      const i = ar.indexOf(ch); if (i !== -1) return String(i);
      const j = fa.indexOf(ch); if (j !== -1) return String(j);
      return ch;
    });
  }

  function parseScore1to5(raw) {
    const s = normDigits(raw).trim();
    if (!s) return 0;
    const m = s.match(/^([1-5])(?:\s*\/\s*5)?$/);
    if (m) return Number(m[1]);
    const n = Number(s);
    return (!isNaN(n) && n >= 1 && n <= 5) ? n : 0;
  }

  function cleanValidEmailToken(raw) {
    const s = stripBidi(raw).trim().toLowerCase().replace(/\s+/g, '');
    const placeholders = ['', '-', '--', '..', '...', '—', 'بدون', 'لا يوجد', 'لايوجد', 'none', 'n/a', 'null', 'na'];
    if (placeholders.includes(s) || s.indexOf('@') === -1 || s.indexOf('.') === -1) return '';
    return s;
  }

  function cleanValidPhoneToken(raw) {
    const d = normDigits(raw).replace(/\D/g, '');
    return d.length >= 7 ? d : '';
  }

  function isTestRow(name, email, opinion) {
    const testTokens = ['تجربة', 'تجربه', 'تست', 'test', 'testing', 'اختبار'];
    const fields = [name, email, opinion].map(x => stripBidi(x).trim().toLowerCase());
    return fields.some(f => testTokens.some(tok => f === tok || f.startsWith(tok + ' ') || f.endsWith(' ' + tok)));
  }

  function parseCsvFallback(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return [];
    const sep = (lines[0].split(';').length > lines[0].split(',').length) ? ';' : ',';
    const splitLine = (line) => {
      const out = [];
      let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === sep && !inQ) {
          out.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      out.push(cur.trim());
      return out;
    };
    const headers = splitLine(lines[0]).map((h, i) => h || ('عمود_' + (i + 1)));
    return lines.slice(1).map(l => {
      const cells = splitLine(l);
      const obj = {};
      headers.forEach((h, i) => { obj[h] = cells[i] !== undefined ? cells[i] : ''; });
      return obj;
    });
  }

  function isMostlyNumericCol(headerName) {
    if (!headerName || !attRawRows.length) return false;
    let checked = 0, numeric = 0;
    for (let i = 0; i < Math.min(15, attRawRows.length); i++) {
      const v = stripBidi(attRawRows[i][headerName] || '').trim();
      if (!v) continue;
      checked++;
      if (parseScore1to5(v) > 0) numeric++;
    }
    return checked > 0 && (numeric / checked) >= 0.6;
  }

  // ترتيب الأولوية بالكلمات (hint تلو hint) لمنع التضارب بين «الاسم على منصة نحن» و«مسجل؟»
  function guessColumn(hints, requireNumeric, excludeNumeric) {
    for (let hIdx = 0; hIdx < hints.length; hIdx++) {
      const k = hints[hIdx].toLowerCase();
      for (let i = 0; i < attHeaders.length; i++) {
        const hdr = attHeaders[i];
        if (String(hdr).toLowerCase().indexOf(k) === -1) continue;
        const isNum = isMostlyNumericCol(hdr);
        if (requireNumeric && !isNum) continue;
        if (excludeNumeric && isNum) continue;
        return hdr;
      }
    }
    return '';
  }

  function autoDetectAllColumns() {
    attColMap = {
      name: guessColumn(['الاسم', 'name'], false, true),
      email: guessColumn(['بريد', 'ايميل', 'إيميل', 'email', 'mail'], false, true),
      phone: guessColumn(['هاتف', 'جوال', 'telephone', 'phone', 'mobile'], false, false),
      nahno: guessColumn(['مسجل', 'registered', 'نحن', 'nahno'], false, true),
      code: guessColumn(['كود', 'code'], false, false),
      gen: guessColumn(['العام', 'عام', 'overall', 'general', '6.'], true, false),
      style: guessColumn(['الأسلوب', 'اسلوب', 'أسلوب', 'style', '7.'], true, false),
      org: guessColumn(['التنظيم', 'تنظيم', 'org', '9.'], true, false),
      op: guessColumn(['رأيك', 'opinion', 'ملاحظاتك على المدرب', '8.'], false, true),
      take: guessColumn(['فكرة', 'مهارة', 'خرجت', 'استفدت', '10.'], false, true),
      sug: guessColumn(['اقتراح', 'مقترح', 'قادمة', '11.'], false, true)
    };
  }

  PM.registerPage('reports_ai', {
    title: 'التقارير الـ 3 والذكاء الاصطناعي',
    icon: '📊',
    render() {
      const u = state.currentUser;
      const isMgmt = u.role === 'FOUNDER' || u.role === 'ME_LEADER';
      if (!isMgmt && repTab !== 'archive') repTab = 'archive';

      const ws = getSelectedWs();
      const meEvals = getWsMeEvals(ws);

      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">📊 مركز التقارير الرسمية ومختبر الذكاء الاصطناعي (Gemini)</h2>
              <div class="muted">اربط ملف الحضور أو تقييمات المقيّمين باسم الورشة لإصدار 3 تقارير PDF معتمدة وحفظها بالنظام.</div>
            </div>
            ${isMgmt ? `
              <div style="min-width:250px;max-width:100%;">
                <select id="rep-ws-select" onchange="PM.pages.reports_ai.onPickWs(this.value)">
                  ${(state.workshops || []).length
                    ? (state.workshops || []).map(w => `<option value="${esc(w.wsId)}" ${ws && w.wsId === ws.wsId ? 'selected' : ''}>${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')
                    : '<option value="">-- لا توجد ورش مسجلة --</option>'}
                </select>
              </div>
            ` : ''}
          </div>

          <div class="tabs-bar">
            ${isMgmt ? `
              <button type="button" class="tab-btn ${repTab === 'audience' ? 'active' : ''}" onclick="PM.pages.reports_ai.setTab('audience')">1️⃣ تقرير الحضور والجمهور (PDF مستقل)</button>
              <button type="button" class="tab-btn ${repTab === 'me_agg' ? 'active' : ''}" onclick="PM.pages.reports_ai.setTab('me_agg')">2️⃣ تقرير المقيّمين M&E المجمّع (${meEvals.length})</button>
              <button type="button" class="tab-btn ${repTab === 'ai_exec' ? 'active' : ''}" onclick="PM.pages.reports_ai.setTab('ai_exec')">3️⃣ التقرير التنفيذي الذكي (Gemini AI)</button>
            ` : ''}
            <button type="button" class="tab-btn ${repTab === 'archive' ? 'active' : ''}" onclick="PM.pages.reports_ai.setTab('archive')">📚 أرشيف التقارير المحفوظة</button>
          </div>

          <div id="rep-tab-body">${this.renderTabBody(ws, meEvals)}</div>
        </div>
      `;
    },
    onMount() {
      if (repTab === 'archive') this.loadArchive(false);
    },
    setTab(t) { repTab = t; PM.navigate('reports_ai'); },
    onPickWs(id) {
      selectedWsId = id;
      aiResult = null;
      PM.navigate('reports_ai');
    },
    renderTabBody(ws, meEvals) {
      if (repTab === 'audience') return this.renderAudienceTab(ws);
      if (repTab === 'me_agg') return this.renderMeAggTab(ws, meEvals);
      if (repTab === 'ai_exec') return this.renderAiTab(ws, meEvals);
      return `<div id="rep-archive-box"><div style="text-align:center;padding:24px;"><span class="spinner"></span></div></div>`;
    },

    renderAudienceTab(ws) {
      const p = attParsed;
      return `
        <div class="dropzone" onclick="document.getElementById('att-file-inp').click()">
          <input type="file" id="att-file-inp" accept=".xlsx,.xls,.csv" class="hidden" onchange="PM.pages.reports_ai.handleAttFile(event)" />
          <div style="font-size:26px;margin-bottom:6px;">📥</div>
          <strong>اضغط هنا لاستيراد ملف حضور وتقييم الجمهور (Excel / CSV من Google Forms)</strong>
          <div class="muted" style="margin-top:4px;">يقرأ النصوص والأرقام بدقة (raw:false)، يستبعد ردود الاختبار، ولا يخلط بين ".. / -" في التكرارات.</div>
        </div>

        ${attHeaders.length ? `
          <div class="card" style="background:rgba(11,4,22,0.55);margin-top:14px;">
            <div style="font-weight:800;color:var(--gold-light);margin-bottom:8px;">مطابقة أعمدة شيت الحضور (تُحفظ تعديلاتك تلقائياً):</div>
            <div class="grid-4" style="gap:8px;">
              ${this.colSelect('name', 'الاسم')}
              ${this.colSelect('email', 'البريد الإلكتروني')}
              ${this.colSelect('phone', 'رقم الهاتف')}
              ${this.colSelect('nahno', 'مسجل في نحنُ؟')}
              ${this.colSelect('code', 'الكود')}
              ${this.colSelect('gen', 'التقييم العام (1-5)')}
              ${this.colSelect('style', 'الأسلوب (1-5)')}
              ${this.colSelect('org', 'التنظيم (1-5)')}
              ${this.colSelect('op', 'رأيك بالمدرب/ة (نص)')}
              ${this.colSelect('take', 'أبرز فكرة / مهارة')}
              ${this.colSelect('sug', 'اقتراحات قادمة')}
              <div class="field" style="margin:0;">
                <label style="font-size:11px;">تصفية الردود التجريبية</label>
                <label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:12px;">
                  <input type="checkbox" ${attSkipTests ? 'checked' : ''} onchange="PM.pages.reports_ai.onSkipTestsChange(this.checked)" />
                  <span>استبعاد ردود «تجربة / test»</span>
                </label>
              </div>
            </div>
            <div style="margin-top:10px;"><button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.reports_ai.reparseAttendance()">🔄 إعادة الفرز والحساب</button></div>
          </div>
        ` : ''}

        ${p ? `
          <div class="grid-4" style="margin-top:14px;">
            <div class="kpi-box"><div><div class="kpi-lbl">الاستجابات / الفريدون</div><div class="kpi-num">${p.rawTotal} / ${p.uniqueCount}</div></div>${p.skippedTests ? `<span class="badge b-warn">استُبعد ${p.skippedTests} تجربة</span>` : ''}</div>
            <div class="kpi-box"><div><div class="kpi-lbl">نسبة التسجيل في «نحنُ»</div><div class="kpi-num">${p.nahnoPct}%</div></div><span class="badge b-ok">${p.nahnoCount} مسجل</span></div>
            <div class="kpi-box"><div><div class="kpi-lbl">تقييم الجمهور العام</div><div class="kpi-num">${p.overallAvg}</div></div><span class="badge b-gold">/ 5</span></div>
            <div class="kpi-box"><div><div class="kpi-lbl">عام | أسلوب | تنظيم</div><div style="font-weight:800;font-size:14px;color:var(--gold-light);margin-top:4px;">${p.genAvg} | ${p.styleAvg} | ${p.orgAvg}</div></div></div>
          </div>

          <div style="display:flex;gap:10px;flex-wrap:wrap;margin:14px 0;">
            <button type="button" class="btn btn-gold" onclick="PM.pages.reports_ai.printAudiencePdf()">🖨️ إصدار PDF تقرير الحضور الرسمي (بتوقيع المؤسسَين)</button>
            <button type="button" class="btn btn-emerald" onclick="PM.pages.reports_ai.saveReportToDb('AUDIENCE_PDF')">💾 حفظ وأرشفة في النظام باسم الورشة</button>
          </div>

          <div class="table-wrap" style="max-height:340px;overflow-y:auto;">
            <table>
              <thead><tr><th>#</th><th>الاسم</th><th>البريد</th><th>الهاتف</th><th>نحنُ</th><th>عام/أسلوب/تنظيم</th><th>رأيك بالمدرب</th></tr></thead>
              <tbody>
                ${p.attendees.slice(0, 60).map((a, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td><b>${esc(a.name)}</b></td>
                    <td dir="ltr" style="font-size:11.5px;">${esc(a.email || '—')}</td>
                    <td dir="ltr">${esc(a.phone || '—')}</td>
                    <td>${esc(a.nahno)}</td>
                    <td>${a.gen || '-'} / ${a.style || '-'} / ${a.org || '-'}</td>
                    <td>${esc(a.opinion)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
          ${p.attendees.length > 60 ? `<div class="muted" style="margin-top:6px;">عرض أول 60 من أصل ${p.attendees.length} مشارك (الطباعة تصدر الجميع).</div>` : ''}
        ` : ''}
      `;
    },
    colSelect(mapKey, lbl) {
      const curVal = attColMap[mapKey] || '';
      return `<div class="field" style="margin:0;">
        <label style="font-size:11px;">${esc(lbl)}</label>
        <select style="padding:6px;font-size:11.5px;" onchange="PM.pages.reports_ai.onColMapChange('${esc(mapKey)}', this.value)">
          <option value="">-- غير محدد --</option>
          ${attHeaders.map(h => `<option value="${esc(h)}" ${h === curVal ? 'selected' : ''}>${esc(h)}</option>`).join('')}
        </select>
      </div>`;
    },
    onColMapChange(key, val) {
      attColMap[key] = val;
      this.reparseAttendance();
    },
    onSkipTestsChange(checked) {
      attSkipTests = checked;
      this.reparseAttendance();
    },
    handleAttFile(evt) {
      const file = evt.target.files[0];
      evt.target.value = '';
      if (!file) return;
      const isCsv = /\.csv$/i.test(file.name);
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          let rows = [];
          if (typeof XLSX !== 'undefined') {
            const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
            rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
          } else if (isCsv) {
            const dec = new TextDecoder('utf-8');
            rows = parseCsvFallback(dec.decode(new Uint8Array(e.target.result)));
          } else {
            toast('مكتبة Excel قيد التحميل — استخدم ملف CSV أو انتظر لحظة.', 'warn');
            return;
          }
          if (!rows.length) { toast('الملف فارغ!', 'warn'); return; }
          attRawRows = rows;
          attHeaders = Object.keys(rows[0]);
          attSkipTests = true;
          autoDetectAllColumns();
          this.reparseAttendance();
        } catch (err) { toast('تعذر قراءة الملف: ' + err.message, 'err'); }
      };
      reader.readAsArrayBuffer(file);
    },
    reparseAttendance() {
      if (!attRawRows.length) return;
      const cName = attColMap.name || '', cEmail = attColMap.email || '', cPhone = attColMap.phone || '';
      const cNahno = attColMap.nahno || '', cCode = attColMap.code || '';
      const cGen = attColMap.gen || '', cStyle = attColMap.style || '', cOrg = attColMap.org || '';
      const cOp = attColMap.op || '', cTake = attColMap.take || '', cSug = attColMap.sug || '';

      const seenKeys = {};
      const attendees = [];
      let nahnoCount = 0;
      let skippedTests = 0;
      const gens = [], styles = [], orgs = [];

      attRawRows.forEach((r, idx) => {
        const name = stripBidi(cName ? (r[cName] || '') : '').trim();
        const rawEmail = stripBidi(cEmail ? (r[cEmail] || '') : '').trim();
        const rawPhone = stripBidi(cPhone ? (r[cPhone] || '') : '').trim();
        const opinion = stripBidi(cOp ? (r[cOp] || '') : '').trim();

        if (attSkipTests && isTestRow(name, rawEmail, opinion)) {
          skippedTests++;
          return;
        }

        const validEmail = cleanValidEmailToken(rawEmail);
        const validPhone = cleanValidPhoneToken(rawPhone);
        const normName = name.toLowerCase().replace(/\s+/g, ' ');

        const dedupeKey = validEmail
          ? ('E:' + validEmail)
          : (validPhone ? ('P:' + validPhone) : (normName ? ('N:' + normName) : ('R:' + idx)));

        if (seenKeys[dedupeKey]) return;
        seenKeys[dedupeKey] = true;

        const nahno = stripBidi(cNahno ? (r[cNahno] || '') : '').trim();
        if (nahno.indexOf('نعم') !== -1 || nahno.toLowerCase() === 'yes') nahnoCount++;

        const g = parseScore1to5(cGen ? r[cGen] : ''); if (g > 0) gens.push(g);
        const s = parseScore1to5(cStyle ? r[cStyle] : ''); if (s > 0) styles.push(s);
        const o = parseScore1to5(cOrg ? r[cOrg] : ''); if (o > 0) orgs.push(o);

        attendees.push({
          name: name || 'مشارك #' + (idx + 1),
          email: validEmail || rawEmail,
          phone: rawPhone,
          nahno: nahno || '—',
          code: stripBidi(cCode ? (r[cCode] || '') : '').trim(),
          gen: g || '',
          style: s || '',
          org: o || '',
          opinion: opinion,
          takeaway: stripBidi(cTake ? (r[cTake] || '') : '').trim(),
          suggestion: stripBidi(cSug ? (r[cSug] || '') : '').trim()
        });
      });

      const avg = a => a.length ? Number((a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)) : 0;
      const genAvg = avg(gens), styleAvg = avg(styles), orgAvg = avg(orgs);
      const validAvgs = [genAvg, styleAvg, orgAvg].filter(x => x > 0);
      const overallAvg = validAvgs.length ? Number((validAvgs.reduce((a, b) => a + b, 0) / validAvgs.length).toFixed(2)) : 0;

      attParsed = {
        rawTotal: attRawRows.length - skippedTests,
        skippedTests: skippedTests,
        uniqueCount: attendees.length,
        nahnoCount: nahnoCount,
        nahnoPct: attendees.length ? Number(((nahnoCount / attendees.length) * 100).toFixed(1)) : 0,
        genAvg, styleAvg, orgAvg, overallAvg,
        attendees,
        qualitative: attendees.filter(a => a.takeaway || a.suggestion).map(a => ({ name: a.name, takeaway: a.takeaway, suggestion: a.suggestion }))
      };
      toast('تم فرز ' + attendees.length + ' مشاركاً فريداً بنجاح ✅', 'ok');
      PM.navigate('reports_ai');
    },
    printAudiencePdf(overrideWs, overrideParsed, metaRow) {
      const ws = overrideWs || getSelectedWs();
      const p = overrideParsed || attParsed;
      if (!p) { toast('استورد ملف الحضور أولاً.', 'warn'); return; }

      const rawTot = p.rawTotal !== undefined ? p.rawTotal : ((metaRow && metaRow.attendanceCount) || 0);
      const uniq = p.uniqueCount !== undefined ? p.uniqueCount : ((metaRow && metaRow.uniqueCount) || 0);
      const nahPct = p.nahnoPct !== undefined ? p.nahnoPct : ((metaRow && metaRow.nahnoPct) || 0);
      const ovAvg = p.overallAvg !== undefined ? p.overallAvg : ((metaRow && metaRow.audienceAvg) || 0);

      const rows1 = (p.attendees || []).map((a, i) => `
        <tr>
          <td>${i + 1}</td>
          <td><b>${esc(a.name)}</b></td>
          <td dir="ltr">${esc(a.email || '—')}</td>
          <td dir="ltr">${esc(a.phone || '—')}</td>
          <td>${esc(a.nahno)}</td>
          <td>${esc(a.code)}</td>
          <td>${a.gen || '-'}</td>
          <td>${a.style || '-'}</td>
          <td>${a.org || '-'}</td>
          <td>${esc(a.opinion)}</td>
        </tr>`).join('');

      const rows2 = (p.qualitative || []).map((q, i) => `
        <tr>
          <td>${i + 1}</td>
          <td><b>${esc(q.name)}</b></td>
          <td>${esc(q.takeaway)}</td>
          <td>${esc(q.suggestion)}</td>
        </tr>`).join('');

      openPrintableReport({
        title: 'تقرير تقييم وحضور الجمهور: ' + (ws ? ws.title : ''),
        subtitle: 'توثيق كامل لبيانات الحضور والتقييمات الرقمية والآراء والمقترحات التطويرية كما وردت دون تعديل',
        signatureMode: 'FOUNDERS_ONLY',
        metaPairs: [
          ['رمز الورشة', ws ? ws.wsId : '—'],
          ['تاريخ الانعقاد', ws ? ws.date : '—'],
          ['المدرب', ws ? ws.trainerName : '—'],
          ['إجمالي الاستجابات / الفريدون', rawTot + ' / ' + uniq],
          ['نسبة منصة نحنُ', nahPct + '%'],
          ['متوسط رضا الجمهور', ovAvg + ' / 5']
        ],
        bodyHtml: `
          <div class="sec-h">أولاً: بيانات الحضور والتقييمات الرقمية والآراء حول المدرب/ة</div>
          <table>
            <thead><tr><th>#</th><th>الاسم</th><th>البريد الإلكتروني</th><th>الهاتف</th><th>مسجل؟</th><th>الكود</th><th>العام</th><th>الأسلوب</th><th>التنظيم</th><th>رأيك بالمدرب/ة</th></tr></thead>
            <tbody>${rows1 || '<tr><td colspan="10" style="text-align:center;">(سجل إحصائي محفوظ بدون صفوف تفصيلية)</td></tr>'}</tbody>
          </table>
          ${rows2 ? `
            <div class="sec-h">ثانياً: الفائدة المكتسبة والمقترحات للورشات القادمة</div>
            <table>
              <thead><tr><th>#</th><th>الاسم</th><th>أبرز فكرة أو مهارة عملية</th><th>اقتراح للورشات القادمة</th></tr></thead>
              <tbody>${rows2}</tbody>
            </table>` : ''}
        `
      });
    },

    renderMeAggTab(ws, meEvals) {
      if (!meEvals.length) {
        return `<p class="muted">لا توجد استمارات مرفوعة من فريق التقييم والمتابعة للورشة المختارة (${esc(ws ? ws.title : '')}) حتى الآن.</p>`;
      }
      const avgAll = (meEvals.reduce((a, b) => a + Number(b.overallAvg || 0), 0) / meEvals.length).toFixed(2);
      return `
        <div class="grid-3" style="margin-bottom:14px;">
          <div class="kpi-box"><div><div class="kpi-lbl">عدد المقيّمين للورشة</div><div class="kpi-num">${meEvals.length}</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">المتوسط العام لفريق M&E</div><div class="kpi-num">${avgAll}</div></div><span class="badge b-gold">/ 5</span></div>
          <div class="kpi-box"><div><div class="kpi-lbl">التوقيع المعتمد</div><div style="font-size:12px;font-weight:800;color:var(--gold-light);margin-top:4px;">الثلاثي (المؤسسان + رئيس/ة التقييم)</div></div></div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn btn-gold" onclick="PM.pages.reports_ai.printMePdf()">🖨️ إصدار PDF التقرير الرسمي لتقييم الورشة (بتوقيع الثلاثة)</button>
          <button type="button" class="btn btn-emerald" onclick="PM.pages.reports_ai.saveReportToDb('ME_PDF')">💾 حفظ وأرشفة تقرير M&E بالنظام</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>الرمز</th><th>اسم المقيّم</th><th>الطابع الزمني</th><th>م1</th><th>م2</th><th>م3</th><th>المتوسط</th></tr></thead>
            <tbody>
              ${meEvals.map((ev, i) => `
                <tr>
                  <td>م${i + 1}</td>
                  <td><b>${esc(ev.evaluatorName)}</b></td>
                  <td dir="ltr">${esc(String(ev.submittedAt || '').slice(0, 19).replace('T', ' '))}</td>
                  <td>${esc(ev.sec1Avg)}</td><td>${esc(ev.sec2Avg)}</td><td>${esc(ev.sec3Avg)}</td>
                  <td><span class="badge b-gold">${esc(ev.overallAvg)}</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
    },
    printMePdf(overrideWs, overrideEvals) {
      const ws = overrideWs || getSelectedWs();
      const evals = overrideEvals || getWsMeEvals(ws);
      if (!evals.length) { toast('لا توجد تقييمات M&E لهذه الورشة.', 'warn'); return; }

      const qs = state.evalQuestions || [];
      const evalMetaRows = evals.map((ev, i) =>
        `<tr><td>م${i + 1}</td><td><b>${esc(ev.evaluatorName)}</b></td><td dir="ltr">${esc(String(ev.submittedAt || '').replace('T', ' '))}</td><td>${esc(ev.overallAvg)} / 5</td></tr>`
      ).join('');

      const buildSecTable = (sk, heading) => {
        const secQs = qs.filter(q => secKey(q.section) === sk);
        const hdrs = evals.map((ev, i) => `<th>${esc(ev.evaluatorName)} (م${i + 1})</th>`).join('');
        const body = secQs.map((q, idx) => {
          const cols = evals.map(ev => {
            const sc = safeJson(ev.scoresJson, {});
            const jMap = safeJson(ev.justificationsJson, {});
            const item = sc[q.id];
            const val = item && typeof item === 'object' ? item.score : item;
            const note = (item && typeof item === 'object' ? item.note : '') || jMap[q.id] || '';
            return `<td style="text-align:center;"><b>${esc(val || '—')}</b>${note ? `<div style="font-size:10px;color:#b91c1c;text-align:right;">${esc(note)}</div>` : ''}</td>`;
          }).join('');
          return `<tr><td>${idx + 1}</td><td>${esc(q.text)}</td>${cols}</tr>`;
        }).join('');
        return `<div class="sec-h">${esc(heading)}</div><table><thead><tr><th>#</th><th>معيار التقييم</th>${hdrs}</tr></thead><tbody>${body}</tbody></table>`;
      };

      const openQs = qs.filter(q => secKey(q.section) === 'OPEN');
      const qualBoxes = evals.map((ev, i) => {
        const op = safeJson(ev.openJson || ev.section4Json, {});
        const lines = openQs.map(q => {
          const ans = op[q.id] !== undefined ? op[q.id] : op[q.text];
          return `<div><b>${esc(q.text)}</b> <span>${esc(ans || 'لا يوجد')}</span></div>`;
        }).join('');
        return `<div style="border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;margin-bottom:10px;background:#f8fafc;">
          <div style="font-weight:800;color:#7c3aed;margin-bottom:4px;">المقيّم (${i + 1}): ${esc(ev.evaluatorName)}</div>
          <div style="font-size:12px;line-height:1.7;">${lines}</div>
          ${ev.headMeComment ? `<div style="margin-top:6px;font-size:11.5px;color:#1d4ed8;"><b>اعتماد رئاسة التقييم:</b> ${esc(ev.headMeComment)}</div>` : ''}
        </div>`;
      }).join('');

      const avgTotal = (evals.reduce((a, b) => a + Number(b.overallAvg || 0), 0) / evals.length).toFixed(2);

      openPrintableReport({
        title: 'التقرير الرسمي لتقييم الورشة التدريبية: ' + (ws ? ws.title : ''),
        subtitle: 'وثيقة رصد وتفريغ استمارات تقييم الجودة والمحتوى وأداء المدرب والتيسير لـ 23 معياراً',
        signatureMode: 'TRI_ME',
        metaPairs: [
          ['رمز الورشة', ws ? ws.wsId : '—'],
          ['تاريخ الرصد / الورشة', ws ? ws.date : '—'],
          ['المدرب', ws ? ws.trainerName : '—'],
          ['عدد استمارات التقييم', String(evals.length)],
          ['المتوسط العام للجودة', avgTotal + ' / 5']
        ],
        bodyHtml: `
          <div class="sec-h">أولاً: سجل المقيّمين المعتمدين</div>
          <table><thead><tr><th>الرمز</th><th>اسم المقيّم</th><th>الطابع الزمني للاستجابة</th><th>المتوسط</th></tr></thead><tbody>${evalMetaRows}</tbody></table>
          ${buildSecTable('SEC1', 'ثانياً: المحور الأول — تقييم أهداف الورشة والمحتوى العلمي')}
          ${buildSecTable('SEC2', 'ثالثاً: المحور الثاني — تقييم أداء المدرب ومهارات الإلقاء')}
          ${buildSecTable('SEC3', 'رابعاً: المحور الثالث — تقييم التنظيم والتيسير والدعم الفني')}
          <div class="sec-h">خامساً: التغذية الراجعة النوعية والمقترحات التطويرية</div>
          ${qualBoxes}
        `
      });
    },

    renderAiTab(ws, meEvals) {
      const hasAtt = Boolean(attParsed);
      const hasMe = meEvals.length > 0;
      return `
        <div class="card" style="background:rgba(11,4,22,0.55);">
          <div style="font-weight:800;color:var(--gold-light);margin-bottom:8px;">مصادر البيانات المتاحة للورشة المختارة (${esc(ws ? ws.title : '')}):</div>
          <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
            <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" id="ai-use-att" ${hasAtt ? 'checked' : ''} ${!hasAtt ? 'disabled' : ''} /> <span>ملف حضور الجمهور (${hasAtt ? attParsed.uniqueCount + ' مشارك' : 'غير مرفوع في التبويب 1'})</span></label>
            <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" id="ai-use-me" ${hasMe ? 'checked' : ''} ${!hasMe ? 'disabled' : ''} /> <span>تقييمات فريق M&E (${meEvals.length} استمارة)</span></label>
            <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" id="ai-share-tr" /> <span>مشاركة التقرير مع مدرب الورشة في بوابته</span></label>
          </div>
          <button type="button" id="btn-run-ai" class="btn btn-gold" onclick="PM.pages.reports_ai.runAiAnalysis()">✨ توليد التقرير التنفيذي الذكي عبر Gemini AI</button>
        </div>

        ${aiResult ? `
          <div class="card" style="border-color:var(--gold);margin-top:14px;">
            <div class="card-header">
              <h3 class="card-title">🧠 مخرجات التقرير التنفيذي الذكي</h3>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.reports_ai.printAiPdf()">🖨️ طباعة PDF التنفيذي (بتوقيع المؤسسَين)</button>
                <button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.reports_ai.saveReportToDb('AI_EXEC_PDF')">💾 حفظ التقرير التنفيذي بالنظام</button>
              </div>
            </div>
            <div style="font-size:13.5px;line-height:1.85;">
              <p><b style="color:var(--gold-light);">🔍 تدقيق البيانات والانحيازات:</b><br>${esc(aiResult.auditFindings)}</p>
              <p><b style="color:var(--gold-light);">⚖️ التحليل المقارن (الجمهور مقابل M&E):</b><br>${esc(aiResult.comparativeAnalysis)}</p>
              <p><b style="color:var(--gold-light);">💡 مؤشرات الأثر ونقاط القوة:</b></p>
              <ul>${(aiResult.keyImpacts || []).concat(aiResult.strengths || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
              <p><b style="color:var(--gold-light);">📌 التوصيات التنفيذية:</b></p>
              <ul>${(aiResult.recommendations || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
              <p><b style="color:var(--gold-light);">🎯 موضوعات مقترحة قادمة:</b> ${(aiResult.suggestedTopics || []).map(x => `<span class="badge b-gold">${esc(x)}</span>`).join(' ')}</p>
              <div style="background:rgba(16,185,129,0.12);border:1px solid var(--ok);padding:12px;border-radius:12px;margin-top:10px;">
                <b style="color:#6ee7b7;">🏛️ القرار التنفيذي الختامي:</b> ${esc(aiResult.executiveVerdict)}
              </div>
            </div>
          </div>
        ` : ''}
      `;
    },
    async runAiAnalysis() {
      const ws = getSelectedWs();
      if (!ws) { toast('يرجى اختيار ورشة أولاً.', 'warn'); return; }
      const useAtt = Boolean(document.getElementById('ai-use-att')?.checked) && attParsed;
      const useMe = Boolean(document.getElementById('ai-use-me')?.checked);
      const meEvals = getWsMeEvals(ws);

      if (!useAtt && (!useMe || !meEvals.length)) {
        toast('يجب توفر مصدر بيانات واحد على الأقل (ملف الحضور أو تقييمات M&E للورشة).', 'warn');
        return;
      }

      const btn = document.getElementById('btn-run-ai');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ جارٍ التحليل العميق عبر Gemini AI...'; }

      const payload = {
        workshop: { wsId: ws.wsId, title: ws.title, track: ws.track, date: ws.date, trainer: ws.trainerName, coTrainer: ws.coTrainerName, topics: ws.topics, notes: ws.notes },
        audienceSummary: useAtt ? {
          rawTotal: attParsed.rawTotal, uniqueCount: attParsed.uniqueCount, nahnoPct: attParsed.nahnoPct,
          genAvg: attParsed.genAvg, styleAvg: attParsed.styleAvg, orgAvg: attParsed.orgAvg, overallAvg: attParsed.overallAvg,
          opinionsSample: attParsed.attendees.map(a => a.opinion).filter(Boolean).slice(0, 150),
          qualitative: attParsed.qualitative.slice(0, 150)
        } : null,
        meSummary: (useMe && meEvals.length) ? {
          count: meEvals.length,
          overallAvg: Number((meEvals.reduce((a, b) => a + Number(b.overallAvg || 0), 0) / meEvals.length).toFixed(2)),
          evaluatorsNotes: meEvals.map(e => ({ evaluator: e.evaluatorName, overall: e.overallAvg, open: safeJson(e.openJson || e.section4Json, {}), headComment: e.headMeComment }))
        } : null
      };

      try {
        const res = await api('generateExecutiveAI', payload);
        if (!res.usedGemini || !res.structured) {
          throw new Error(res.error || 'تعذر توليد التحليل من Gemini.');
        }
        aiResult = res.structured;
        toast('تم توليد التقرير التنفيذي بالذكاء الاصطناعي بنجاح 🤖✨', 'ok');
        PM.navigate('reports_ai');
      } catch (err) {
        toast(err.message, 'err');
        if (btn) { btn.disabled = false; btn.textContent = '✨ توليد التقرير التنفيذي الذكي عبر Gemini AI'; }
      }
    },
    printAiPdf(overrideWs, overrideAi, overrideMeta) {
      const ws = overrideWs || getSelectedWs();
      const ai = overrideAi || aiResult || {};
      const fallbackText = (overrideMeta && overrideMeta.htmlOrText) || '';
      if (!Object.keys(ai).length && !fallbackText) {
        toast('ولّد التقرير الذكي أولاً.', 'warn');
        return;
      }
      const meEvals = getWsMeEvals(ws);
      const meAvg = (overrideMeta && overrideMeta.meAvg) || (meEvals.length ? (meEvals.reduce((a, b) => a + Number(b.overallAvg || 0), 0) / meEvals.length).toFixed(2) : '—');
      const attAvg = (overrideMeta && overrideMeta.audienceAvg) || (attParsed ? attParsed.overallAvg : '—');
      const attCount = (overrideMeta && overrideMeta.uniqueCount) || (attParsed ? attParsed.uniqueCount : '—');
      const nahnoPct = (overrideMeta && overrideMeta.nahnoPct) || (attParsed ? attParsed.nahnoPct : '—');

      const bodyHtml = ai.executiveVerdict || ai.auditFindings ? `
        <div class="sec-h">1. تدقيق جودة البيانات والحضور والانحياز</div>
        <p style="font-size:13px;line-height:1.8;">${esc(ai.auditFindings || '—')}</p>
        <div class="sec-h">2. التحليل المقارن (تقييم الجمهور مقابل فريق الجودة M&E)</div>
        <p style="font-size:13px;line-height:1.8;">${esc(ai.comparativeAnalysis || '—')}</p>
        <div class="sec-h">3. مؤشرات الأثر ونقاط القوة</div>
        <ul style="font-size:13px;line-height:1.8;">${(ai.keyImpacts || []).concat(ai.strengths || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <div class="sec-h">4. التوصيات التنفيذية والمواضيع المقترحة</div>
        <ul style="font-size:13px;line-height:1.8;">${(ai.recommendations || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <p style="font-size:12.5px;"><b>مواضيع مقترحة للخطة القادمة:</b> ${(ai.suggestedTopics || []).map(x => esc(x)).join(' • ')}</p>
        <div style="background:#f5f3ff;border:2px solid #7c3aed;border-radius:10px;padding:12px;margin-top:12px;">
          <strong style="color:#4c1d95;">القرار التنفيذي الختامي:</strong> ${esc(ai.executiveVerdict || fallbackText)}
        </div>
      ` : `<div class="sec-h">ملخص التقرير التنفيذي</div><p style="font-size:13px;line-height:1.9;white-space:pre-line;">${esc(fallbackText)}</p>`;

      openPrintableReport({
        title: 'التقرير التنفيذي الذكي (AI): ' + (ws ? ws.title : ''),
        subtitle: 'تحليل جودة وأثر مؤسسي شامل بالذكاء الاصطناعي — صادر للإدارة العليا',
        signatureMode: 'FOUNDERS_ONLY',
        metaPairs: [
          ['الورشة / المسار', (ws ? ws.wsId + ' | ' + (ws.track || '') : '—')],
          ['تاريخ الانعقاد', ws ? ws.date : '—'],
          ['المدرب', ws ? (ws.trainerName + (ws.coTrainerName ? ' & ' + ws.coTrainerName : '')) : '—'],
          ['الحضور الفريد / نحنُ', attCount + ' (' + nahnoPct + '%)'],
          ['متوسط الجمهور', attAvg + ' / 5'],
          ['متوسط M&E', meAvg + ' / 5']
        ],
        bodyHtml: bodyHtml
      });
    },

    async saveReportToDb(reportType) {
      if (isSavingReport) return;
      const ws = getSelectedWs();
      if (!ws) { toast('يرجى اختيار ورشة أولاً.', 'warn'); return; }
      if (reportType === 'AI_EXEC_PDF' && !aiResult) {
        toast('ولّد التقرير التنفيذي الذكي أولاً قبل الحفظ.', 'warn');
        return;
      }
      if (reportType === 'AUDIENCE_PDF' && !attParsed) {
        toast('استورد ملف الحضور أولاً قبل الحفظ.', 'warn');
        return;
      }

      const meEvals = getWsMeEvals(ws);
      const meAvg = meEvals.length ? Number((meEvals.reduce((a, b) => a + Number(b.overallAvg || 0), 0) / meEvals.length).toFixed(2)) : 0;
      const shareTr = Boolean(document.getElementById('ai-share-tr')?.checked);

      const compactAtt = attParsed ? {
        rawTotal: attParsed.rawTotal, uniqueCount: attParsed.uniqueCount,
        nahnoCount: attParsed.nahnoCount, nahnoPct: attParsed.nahnoPct,
        genAvg: attParsed.genAvg, styleAvg: attParsed.styleAvg, orgAvg: attParsed.orgAvg, overallAvg: attParsed.overallAvg,
        attendees: attParsed.attendees.slice(0, 120),
        qualitative: attParsed.qualitative.slice(0, 80)
      } : {};

      isSavingReport = true;
      try {
        await api('saveExecutiveReport', {
          wsId: ws.wsId,
          wsTitle: ws.title,
          trainerName: ws.trainerName + (ws.coTrainerName ? ' و ' + ws.coTrainerName : ''),
          workshopDate: ws.date,
          reportType: reportType,
          attendanceCount: attParsed ? attParsed.rawTotal : 0,
          uniqueCount: attParsed ? attParsed.uniqueCount : 0,
          nahnoPct: attParsed ? attParsed.nahnoPct : 0,
          audienceAvg: attParsed ? attParsed.overallAvg : 0,
          meAvg: meAvg,
          summary: { meCount: meEvals.length, meAvg: meAvg },
          aiStructured: reportType === 'AI_EXEC_PDF' ? (aiResult || {}) : {},
          attendanceSummary: compactAtt,
          sharedWithTrainer: reportType === 'AI_EXEC_PDF' ? shareTr : false,
          htmlOrText: reportType === 'AI_EXEC_PDF' && aiResult ? aiResult.executiveVerdict : ''
        });
        toast('تم حفظ وأرشفة التقرير باسم الورشة في قاعدة البيانات بنجاح ✅', 'ok');
        await loadModule('EXECUTIVE_REPORTS', true);
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        isSavingReport = false;
      }
    },

    onSearchArchive(v) {
      archiveSearch = v;
      this.renderArchiveTable();
    },

    renderArchiveTable() {
      const box = document.getElementById('rep-archive-box');
      if (!box) return;
      const u = state.currentUser;
      const isMgmt = u.role === 'FOUNDER' || u.role === 'ME_LEADER';
      const q = archiveSearch.trim().toLowerCase();

      const visibleList = archiveList.filter(r => {
        if (!isMgmt && !isTrueFlag(r.sharedWithTrainer)) return false;
        if (!q) return true;
        return String(r.wsTitle || '').toLowerCase().includes(q)
          || String(r.wsId || '').toLowerCase().includes(q)
          || String(r.trainerName || '').toLowerCase().includes(q)
          || String(r.workshopDate || '').toLowerCase().includes(q);
      });

      const typeLbl = { AUDIENCE_PDF: 'تقرير الحضور والجمهور', ME_PDF: 'تقرير المقيّمين M&E', AI_EXEC_PDF: 'التقرير التنفيذي AI' };

      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <span class="badge b-info">${visibleList.length} تقرير محفوظ</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" style="max-width:230px;padding:6px 10px;" placeholder="🔍 بحث باسم الورشة أو الرمز..." value="${esc(archiveSearch)}" oninput="PM.pages.reports_ai.onSearchArchive(this.value)" />
            <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.reports_ai.loadArchive(true)">🔄 تحديث الأرشيف</button>
          </div>
        </div>
        ${visibleList.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>النوع</th><th>الورشة</th><th>التاريخ</th><th>الحضور/نحنُ</th><th>الجمهور / M&E</th><th>مشاركة المدرب</th><th>إجراءات</th></tr></thead>
              <tbody>
                ${visibleList.map(r => `
                  <tr>
                    <td><span class="badge b-gold">${esc(typeLbl[r.reportType] || r.reportType)}</span></td>
                    <td><b>${esc(r.wsTitle)}</b><br><span class="muted mono" style="font-size:11px;">${esc(r.wsId)}</span></td>
                    <td>${esc(r.workshopDate)}</td>
                    <td>${esc(r.uniqueCount)} (${esc(r.nahnoPct)}%)</td>
                    <td>${esc(r.audienceAvg)} / ${esc(r.meAvg)}</td>
                    <td>${isTrueFlag(r.sharedWithTrainer) ? '<span class="badge b-ok">مشترك</span>' : '<span class="badge b-info">إداري</span>'}</td>
                    <td>
                      <div style="display:flex;gap:5px;">
                        <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.reports_ai.reprintSaved('${esc(r.reportId)}')">🖨️ طباعة PDF</button>
                        ${u.role === 'FOUNDER' ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.reports_ai.deleteSaved('${esc(r.reportId)}')">🗑️</button>` : ''}
                      </div>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : '<p class="muted">لا توجد تقارير محفوظة مطابقة لعرضها.</p>'}`;
    },

    async loadArchive(force) {
      const box = document.getElementById('rep-archive-box');
      if (!box) return;
      try {
        archiveList = await loadModule('EXECUTIVE_REPORTS', force);
        this.renderArchiveTable();
      } catch (err) {
        box.innerHTML = `<div class="badge b-err">${esc(err.message)}</div>`;
      }
    },
    reprintSaved(reportId) {
      const r = archiveList.find(x => String(x.reportId) === String(reportId));
      if (!r) return;
      const ws = (state.workshops || []).find(w => String(w.wsId) === String(r.wsId)) || { wsId: r.wsId, title: r.wsTitle, date: r.workshopDate, trainerName: r.trainerName, track: '' };
      if (r.reportType === 'AUDIENCE_PDF') {
        this.printAudiencePdf(ws, safeJson(r.attendanceSummaryJson, {}), r);
      } else if (r.reportType === 'ME_PDF') {
        this.printMePdf(ws, getWsMeEvals(ws));
      } else {
        this.printAiPdf(ws, safeJson(r.aiStructuredJson, {}), r);
      }
    },
    async deleteSaved(reportId) {
      if (!confirm('حذف هذا التقرير من الأرشيف؟')) return;
      try {
        await api('deleteExecutiveReport', { reportId: reportId });
        toast('تم حذف التقرير.', 'info');
        this.loadArchive(true);
      } catch (err) { toast(err.message, 'err'); }
    }
  });
})();