// ============================================================================
// PARAMIND OS v4.2 — mod_invites.js (FIXED & COMPLETE)
// المهمة: منصة دعوات مشتركي «نحنُ» (للمؤسسين فقط) + Auto-Failover + قوائم التسليم
// ============================================================================

(function () {
  const { esc, toast, api, state, loadModule, exportExcelSheets } = window.PM;

  const INV_STORE_KEY = 'paramind_invites_v42';
  let invTab = 'sent'; // 'sent' | 'handoff' | 'failed' | 'logs'
  let handoffFilter = 'all'; // 'all' | 'noemail' | 'failed'
  let searchQuery = '';
  let isSending = false;
  let isPaused = false;
  let logsCache = [];
  let loadedFromCloud = false;

  let inv = {
    relays: [], // [{ id, label, email, webhookUrl, limit, sentCount, status:'active'|'backup'|'banned', liveQuota }]
    primaryStatus: 'active', // 'active' | 'banned'
    primarySent: 0,
    primaryLimit: 95,
    primaryQuota: null,
    primaryEmail: 'الحساب الأساسي (PARAMIND_OS)',
    autoFailover: true,
    delayMs: 1000,
    wsId: '',
    wsTitle: '',
    wsTime: '',
    wsTrainer: '',
    waLink: '',
    subject: 'دعوة هامة وعاجلة: الانضمام لمجموعة الورشة — مبادرة PARAMIND',
    body: 'تحية طيبة {الاسم}،\n\nمنصة «نحنُ» ومبادرة PARAMIND يسعدهما تأكيد قبول تسجيلك في ورشة «{الورشة}».\nالموعد: {الموعد} | التقديم: {المدرب}\n\nيرجى الانضمام الفوري لمجموعة الواتساب الرسمية للورشة:\n{الرابط}\n\nملاحظة: الانضمام إلزامي لتأكيد حضورك وإصدار الشهادة المعتمدة.',
    rawRows: [],
    headers: [],
    colMap: { name: '', email: '', phone: '' },
    participants: [] // { id, name, email, phone, intlPhone, category:'valid'|'noemail'|'invalid', dispatchStatus:'pending'|'sent'|'failed'|'noemail', senderUsed, errorReason, timestamp, manualContacted }
  };

  function stripBidi(s) {
    return String(s || '').replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '');
  }

  function loadLocal() {
    try {
      const saved = localStorage.getItem(INV_STORE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        Object.assign(inv, parsed);
        if (!inv.colMap) inv.colMap = { name: '', email: '', phone: '' };
      }
      if (!loadedFromCloud && !inv.relays.length && state.settings && state.settings.INVITES_RELAY_URLS) {
        const cloudRelays = JSON.parse(state.settings.INVITES_RELAY_URLS);
        if (Array.isArray(cloudRelays) && cloudRelays.length) inv.relays = cloudRelays;
      }
      loadedFromCloud = true;
    } catch (e) {}
  }

  function saveLocal() {
    try { localStorage.setItem(INV_STORE_KEY, JSON.stringify(inv)); } catch (e) {}
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text)
        .then(() => toast(successMsg || 'تم النسخ بنجاح ✅', 'ok'))
        .catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast(successMsg || 'تم النسخ بنجاح ✅', 'ok');
    } catch (e) {
      toast('تعذر النسخ التلقائي، يرجى النسخ يدوياً.', 'warn');
    }
    document.body.removeChild(ta);
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function digitsOnly(s) {
    return stripBidi(s).replace(/\D/g, '');
  }

  function normPhoneDisplay(raw) {
    if (!raw) return 'غير مسجل';
    let d = digitsOnly(raw);
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('96207') && d.length === 13) return '0' + d.slice(4);
    if (d.startsWith('9627') && d.length === 12) return '0' + d.slice(3);
    if (d.startsWith('7') && d.length === 9) return '0' + d;
    return d || stripBidi(raw).trim() || 'غير مسجل';
  }

  function formatIntlJordan(raw) {
    let d = digitsOnly(raw);
    if (!d) return '';
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('96207') && d.length === 13) return '962' + d.slice(4);
    if (d.startsWith('07') && d.length === 10) return '962' + d.slice(1);
    if (d.startsWith('7') && d.length === 9) return '962' + d;
    return d;
  }

  function isValidEmail(em) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(stripBidi(em).trim());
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

  function getHandoffList() {
    return inv.participants.filter(p => p.category === 'noemail' || p.dispatchStatus === 'failed');
  }

  function getFilteredHandoff() {
    return getHandoffList().filter(p => {
      if (handoffFilter === 'noemail') return p.category === 'noemail';
      if (handoffFilter === 'failed') return p.dispatchStatus === 'failed';
      return true;
    });
  }

  function getActiveSender() {
    if (inv.primaryStatus === 'active' && inv.primarySent < inv.primaryLimit) {
      return {
        isPrimary: true,
        id: 'PRIMARY',
        email: inv.primaryEmail,
        limit: inv.primaryLimit,
        sentCount: inv.primarySent
      };
    }
    const activeRelay = inv.relays.find(x => x.status === 'active' && x.webhookUrl && x.sentCount < x.limit);
    if (activeRelay) return Object.assign({ isPrimary: false }, activeRelay);

    const backupRelay = inv.relays.find(x => x.status === 'backup' && x.webhookUrl && x.sentCount < x.limit);
    if (backupRelay) {
      backupRelay.status = 'active';
      return Object.assign({ isPrimary: false }, backupRelay);
    }
    return null;
  }

  function personalize(tpl, name) {
    return String(tpl || '')
      .split('{الاسم}').join(name || 'المشارك الكريم')
      .split('{الورشة}').join(inv.wsTitle || 'ورشة PARAMIND')
      .split('{الموعد}').join(inv.wsTime || '—')
      .split('{المدرب}').join(inv.wsTrainer || 'فريق التدريب المعتمد')
      .split('{الرابط}').join(inv.waLink || '#');
  }

  function buildEmailHtml(name) {
    const bodyHtml = esc(personalize(inv.body, name)).replace(/\n/g, '<br>');
    return `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#f4f4f8;padding:18px;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:2px solid #d4af37;border-radius:14px;overflow:hidden;">
        <div style="background:#1a0d30;padding:16px 22px;border-bottom:3px solid #d4af37;">
          <strong style="color:#f6d876;font-size:17px;">مبادرة PARAMIND | قسم التدريب والورش</strong>
        </div>
        <div style="padding:22px;color:#1e293b;font-size:14.5px;line-height:1.85;">
          <p>${bodyHtml}</p>
          <div style="text-align:center;margin:22px 0;">
            <a href="${esc(inv.waLink)}" style="background:#1a0d30;color:#f6d876;text-decoration:none;padding:12px 26px;border-radius:10px;font-weight:bold;display:inline-block;border:1px solid #d4af37;">الانضمام الفوري لمجموعة الواتساب</a>
          </div>
          <div style="background:#fefce8;border:1px solid #fde047;border-radius:8px;padding:10px;font-size:12px;color:#713f12;">
            في حال لم يعمل الزر أعلاه، انسخ الرابط التالي:<br>
            <a href="${esc(inv.waLink)}" style="color:#2a174a;word-break:break-all;">${esc(inv.waLink)}</a>
          </div>
        </div>
      </div>
    </div>`;
  }

  function buildWhatsAppDirectUrl(p) {
    const msg = `مرحباً ${p.name}، معك فريق التنسيق في مبادرة PARAMIND.\nنشاركك رابط مجموعة الواتساب الرسمية لورشة «${inv.wsTitle}»:\n${inv.waLink}`;
    return `https://wa.me/${p.intlPhone}?text=${encodeURIComponent(msg)}`;
  }

  function updateLiveCounters() {
    const total = inv.participants.length;
    const sentCnt = inv.participants.filter(p => p.dispatchStatus === 'sent').length;
    const handoffCnt = getHandoffList().length;
    const failCnt = inv.participants.filter(p => p.dispatchStatus === 'failed').length;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setTxt('inv-kpi-total', total);
    setTxt('inv-kpi-sent', sentCnt);
    setTxt('inv-kpi-handoff', handoffCnt);
    setTxt('inv-kpi-fail', failCnt);
    setTxt('inv-tab-cnt-sent', sentCnt);
    setTxt('inv-tab-cnt-handoff', handoffCnt);
    setTxt('inv-tab-cnt-fail', failCnt);
  }

  PM.registerPage('invites', {
    title: 'دعوات مشتركي «نحنُ»',
    icon: '📨',
    render() {
      loadLocal();
      const total = inv.participants.length;
      const sentCnt = inv.participants.filter(p => p.dispatchStatus === 'sent').length;
      const handoffCnt = getHandoffList().length;
      const failCnt = inv.participants.filter(p => p.dispatchStatus === 'failed').length;
      const activeSender = getActiveSender();

      const firstValid = inv.participants.find(p => p.category === 'valid');
      const previewName = firstValid ? firstValid.name : 'سارة محمود العبدالله';

      return `
        <div class="grid-4" style="margin-bottom:14px;">
          <div class="kpi-box"><div><div class="kpi-lbl">إجمالي المستوردين</div><div class="kpi-num" id="inv-kpi-total">${total}</div></div><span class="badge b-gold">سجل</span></div>
          <div class="kpi-box"><div><div class="kpi-lbl">تم الإرسال بالبريد</div><div class="kpi-num" id="inv-kpi-sent" style="color:#6ee7b7;">${sentCnt}</div></div><span class="badge b-ok">✓</span></div>
          <div class="kpi-box"><div><div class="kpi-lbl">متبقي للتسليم (التنسيق)</div><div class="kpi-num" id="inv-kpi-handoff" style="color:#fcd34d;">${handoffCnt}</div></div><span class="badge b-warn">يدوي</span></div>
          <div class="kpi-box"><div><div class="kpi-lbl">إيميلات متعطلة / فشل</div><div class="kpi-num" id="inv-kpi-fail" style="color:#fca5a5;">${failCnt}</div></div><span class="badge b-err">!</span></div>
        </div>

        <!-- إدارة الحسابات والتبديل التلقائي -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">📨 محرك الإرسال والتبديل التلقائي (Auto-Failover)</h2>
              <div class="muted">المرسل النشط حالياً: <b class="gold-text">${esc(activeSender ? activeSender.email : 'لا يوجد حساب متاح')}</b></div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" ${inv.autoFailover ? 'checked' : ''} onchange="PM.pages.invites.toggleFailover(this.checked)" /> <span>تبديل تلقائي عند امتلاء الرصيد</span></label>
              <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.invites.checkQuotas()">📊 فحص الرصيد</button>
              <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.invites.openRelayCodeModal()">🔗 كود الحساب الاحتياطي</button>
              <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.invites.openAddRelayModal()">➕ إضافة حساب /exec احتياطي</button>
            </div>
          </div>
          <div class="grid-3">
            <div class="card" style="margin:0;background:rgba(11,4,22,0.65);border-color:${inv.primaryStatus === 'active' ? 'var(--gold)' : 'var(--err)'};">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <b>الحساب الأساسي (PARAMIND_OS)</b>
                <span class="badge ${inv.primaryStatus === 'active' ? 'b-ok' : 'b-err'}">${inv.primaryStatus === 'active' ? 'نشط' : 'ممتلئ/متوقف'}</span>
              </div>
              <div class="muted" style="margin:6px 0;" dir="ltr">${esc(inv.primaryEmail)}</div>
              <div style="font-size:12px;">المُرسل: <b>${inv.primarySent}/${inv.primaryLimit}</b> ${inv.primaryQuota !== null ? '• المتبقي في Gmail: <b>' + inv.primaryQuota + '</b>' : ''}</div>
              ${inv.primaryStatus !== 'active' ? `<button type="button" class="btn btn-outline btn-sm" style="margin-top:8px;" onclick="PM.pages.invites.activatePrimary()">تفعيل</button>` : ''}
            </div>
            ${inv.relays.map((r, i) => `
              <div class="card" style="margin:0;background:rgba(11,4,22,0.65);border-color:${r.status === 'active' ? 'var(--gold)' : (r.status === 'banned' ? 'var(--err)' : 'var(--border-soft)')};">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <b>${esc(r.label)}</b>
                  <span class="badge ${r.status === 'active' ? 'b-ok' : (r.status === 'banned' ? 'b-err' : 'b-info')}">${esc(r.status)}</span>
                </div>
                <div class="muted" style="margin:6px 0;" dir="ltr">${esc(r.email)}</div>
                <div style="font-size:12px;">المُرسل: <b>${r.sentCount}/${r.limit}</b> ${r.liveQuota !== undefined ? '• المتبقي: <b>' + r.liveQuota + '</b>' : ''}</div>
                <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
                  ${r.status !== 'active' ? `<button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.invites.activateRelay(${i})">تفعيل</button>` : ''}
                  <button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.invites.deleteRelay(${i})">حذف</button>
                </div>
              </div>`).join('')}
          </div>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.invites.restoreAccounts()">🔄 تصفير عدادات اليوم وإعادة تنشيط الحسابات</button>
            <button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.invites.clearParticipants()">🧹 مسح قائمة المشاركين (ورشة جديدة)</button>
          </div>
        </div>

        <div class="grid-2">
          <!-- 1. استيراد ملف نحنُ -->
          <div class="card">
            <h3 class="card-title" style="margin-bottom:10px;">📥 1. استيراد ملف مشتركي «نحنُ» (Excel / CSV)</h3>
            <div class="dropzone" id="inv-dropzone" onclick="document.getElementById('inv-file-inp').click()">
              <input type="file" id="inv-file-inp" accept=".xlsx,.xls,.csv" class="hidden" onchange="PM.pages.invites.handleFile(event)" />
              <div style="font-size:24px;">📂</div>
              <strong>اسحب أو اختر ملف Excel / CSV</strong>
              <div class="muted">يفرز أصحاب الإيميلات الصحيحة، ويعزل فاقدي البريد فوراً للتسليم اليدوي.</div>
            </div>
            ${inv.headers.length ? `
              <div class="grid-3" style="margin-top:10px;gap:8px;">
                ${this.colSel('inv-c-name', 'name', 'عمود الاسم', ['الاسم', 'name', 'مشترك'])}
                ${this.colSel('inv-c-email', 'email', 'عمود الإيميل', ['بريد', 'ايميل', 'email', 'mail'])}
                ${this.colSel('inv-c-phone', 'phone', 'عمود الهاتف', ['هاتف', 'جوال', 'telephone', 'phone'])}
              </div>
              <div style="margin-top:8px;"><button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.invites.reparse()">🔄 إعادة الفرز</button></div>
            ` : ''}

            <!-- المعاينة الحية لصندوق الوارد -->
            <div style="margin-top:14px;background:#f8fafc;color:#0f172a;border-radius:12px;padding:12px;border:1px solid #cbd5e1;">
              <div style="font-size:11px;font-weight:800;color:#059669;margin-bottom:6px;">● معاينة حية لرسالة المشارك</div>
              <div style="font-size:12.5px;font-weight:800;color:#1a0d30;" id="inv-prev-sub">${esc(inv.subject)}</div>
              <div style="font-size:11px;color:#64748b;margin:4px 0 8px;">إلى: <b>${esc(previewName)}</b></div>
              <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;font-size:11.5px;white-space:pre-line;line-height:1.65;" id="inv-prev-body">${esc(personalize(inv.body, previewName))}</div>
            </div>
          </div>

          <!-- 2. إعداد الورشة ونص الدعوة -->
          <div class="card">
            <h3 class="card-title" style="margin-bottom:10px;">✍️ 2. بيانات الورشة ونص الدعوة</h3>
            <div class="grid-2" style="gap:8px;">
              <div class="field" style="margin:0;">
                <label>اختر من جدول الورش</label>
                <select onchange="PM.pages.invites.pickWs(this.value)">
                  <option value="">-- اختياري: تعبئة تلقائية --</option>
                  ${state.workshops.map(w => `<option value="${esc(w.wsId)}" ${inv.wsId === w.wsId ? 'selected' : ''}>${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}
                </select>
              </div>
              <div class="field" style="margin:0;"><label>عنوان الورشة *</label><input type="text" id="inv-ws-title" value="${esc(inv.wsTitle)}" oninput="PM.pages.invites.syncFields()" /></div>
              <div class="field" style="margin:0;"><label>الموعد</label><input type="text" id="inv-ws-time" value="${esc(inv.wsTime)}" oninput="PM.pages.invites.syncFields()" /></div>
              <div class="field" style="margin:0;"><label>المدرب / التقديم</label><input type="text" id="inv-ws-trainer" value="${esc(inv.wsTrainer)}" oninput="PM.pages.invites.syncFields()" /></div>
            </div>
            <div class="field" style="margin-top:8px;"><label>رابط قروب الواتساب الرسمي *</label><input type="url" id="inv-wa-link" dir="ltr" value="${esc(inv.waLink)}" oninput="PM.pages.invites.syncFields()" /></div>
            <div class="field"><label>عنوان البريد (Subject)</label><input type="text" id="inv-subject" value="${esc(inv.subject)}" oninput="PM.pages.invites.syncFields()" /></div>
            <div class="field">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;flex-wrap:wrap;gap:4px;">
                <label style="margin:0;">نص الرسالة</label>
                <div style="display:flex;gap:4px;flex-wrap:wrap;">
                  ${['{الاسم}', '{الورشة}', '{الموعد}', '{المدرب}', '{الرابط}'].map(tok =>
                    `<button type="button" class="btn btn-outline btn-sm" style="padding:2px 7px;font-size:11px;" onclick="PM.pages.invites.insertTok('${tok}')">${tok}</button>`
                  ).join('')}
                </div>
              </div>
              <textarea id="inv-body" rows="6" oninput="PM.pages.invites.syncFields()">${esc(inv.body)}</textarea>
            </div>
          </div>
        </div>

        <!-- 3. محرك الإرسال وقوائم التسليم -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">🚀 3. الإرسال الجماعي وقوائم التسليم للتنسيق (5 أرقام / دفعة)</h3>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <select id="inv-delay" style="width:auto;padding:7px 10px;" onchange="PM.pages.invites.syncFields()">
                <option value="300" ${inv.delayMs == 300 ? 'selected' : ''}>سرعة 0.3 ث</option>
                <option value="1000" ${inv.delayMs == 1000 ? 'selected' : ''}>أمان (1 ثانية)</option>
                <option value="2000" ${inv.delayMs == 2000 ? 'selected' : ''}>حماية قصوى (2 ثانية)</option>
              </select>
              <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.invites.sendTest()">🧪 إرسال تجريبي</button>
              <button type="button" id="btn-inv-start" class="btn btn-emerald btn-sm" ${isSending ? 'disabled' : ''} onclick="PM.pages.invites.startDispatch()">🚀 بدء الإرسال الآن</button>
              <button type="button" id="btn-inv-pause" class="btn btn-gold btn-sm ${isSending ? '' : 'hidden'}" onclick="PM.pages.invites.togglePause()">${isPaused ? '▶️ استئناف' : '⏸️ إيقاف مؤقت'}</button>
            </div>
          </div>

          <div style="margin-bottom:12px;">
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
              <span id="inv-prog-txt">${isSending ? 'جارٍ الإرسال...' : 'جاهز للإرسال'}</span>
              <span id="inv-prog-pct">0%</span>
            </div>
            <div class="progress-bar"><div class="progress-fill" id="inv-prog-bar"></div></div>
          </div>

          <div class="tabs-bar" style="justify-content:space-between;align-items:center;">
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="tab-btn ${invTab === 'sent' ? 'active' : ''}" onclick="PM.pages.invites.setTab('sent')">✅ تم الإرسال (<span id="inv-tab-cnt-sent">${sentCnt}</span>)</button>
              <button type="button" class="tab-btn ${invTab === 'handoff' ? 'active' : ''}" onclick="PM.pages.invites.setTab('handoff')">📋 تسليم للتنسيق 5/دفعة (<span id="inv-tab-cnt-handoff">${handoffCnt}</span>)</button>
              <button type="button" class="tab-btn ${invTab === 'failed' ? 'active' : ''}" onclick="PM.pages.invites.setTab('failed')">⚠️ إيميلات متعطلة (<span id="inv-tab-cnt-fail">${failCnt}</span>)</button>
              <button type="button" class="tab-btn ${invTab === 'logs' ? 'active' : ''}" onclick="PM.pages.invites.setTab('logs')">☁️ سجل البريد السحابي</button>
            </div>
            <input type="text" style="max-width:220px;padding:6px 10px;" placeholder="🔍 بحث بالاسم أو الهاتف..." value="${esc(searchQuery)}" oninput="PM.pages.invites.onSearchTable(this.value)" />
          </div>

          <div id="inv-tab-body">${this.renderInvTab()}</div>
        </div>
      `;
    },
    onMount() {
      const dz = document.getElementById('inv-dropzone');
      if (dz) {
        ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('dragover'); }));
        ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('dragover'); }));
        dz.addEventListener('drop', (e) => {
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
            this.processExcelFile(e.dataTransfer.files[0]);
          }
        });
      }
      if (invTab === 'logs') this.loadCloudLogs();
    },
    colSel(id, mapKey, lbl, hints) {
      const savedCol = inv.colMap && inv.colMap[mapKey] && inv.headers.includes(inv.colMap[mapKey]) ? inv.colMap[mapKey] : '';
      const m = savedCol || inv.headers.find(h => hints.some(k => String(h).toLowerCase().indexOf(k) !== -1)) || '';
      return `<div class="field" style="margin:0;">
        <label style="font-size:11px;">${lbl}</label>
        <select id="${id}" style="padding:6px;font-size:11.5px;" onchange="PM.pages.invites.reparse()">
          <option value="">-- غير محدد --</option>
          ${inv.headers.map(h => `<option value="${esc(h)}" ${h === m ? 'selected' : ''}>${esc(h)}</option>`).join('')}
        </select>
      </div>`;
    },
    onSearchTable(v) {
      searchQuery = v;
      const body = document.getElementById('inv-tab-body');
      if (body && invTab !== 'logs') body.innerHTML = this.renderInvTab();
    },
    renderInvTab() {
      const q = searchQuery.trim().toLowerCase();
      const matchQ = (p) => !q || String(p.name).toLowerCase().includes(q) || String(p.email).toLowerCase().includes(q) || String(p.phone).toLowerCase().includes(q);

      if (invTab === 'sent') {
        const list = inv.participants.filter(p => p.dispatchStatus === 'sent' && matchQ(p));
        return `<div class="table-wrap"><table><thead><tr><th>#</th><th>الاسم</th><th>البريد</th><th>الهاتف</th><th>الحساب المرسل</th><th>الوقت</th></tr></thead><tbody>
          ${list.length ? list.map((p, i) => `<tr><td>${i + 1}</td><td><b>${esc(p.name)}</b></td><td dir="ltr">${esc(p.email)}</td><td dir="ltr">${esc(p.phone)}</td><td dir="ltr" style="font-size:11.5px;">${esc(p.senderUsed)}</td><td>${esc(p.timestamp)}</td></tr>`).join('') : '<tr><td colspan="6" style="text-align:center;padding:20px;" class="muted">لا توجد رسائل مرسلة بعد.</td></tr>'}
        </tbody></table></div>`;
      }
      if (invTab === 'handoff') {
        const list = getFilteredHandoff().filter(matchQ);
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.invites.exportHandoffExcel()">📥 تحميل Excel (دفعات 5 أرقام)</button>
              <button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.invites.exportHandoffVCF()">📇 تحميل جهات اتصال للجوال (VCF)</button>
              <button type="button" class="btn btn-blue btn-sm" onclick="PM.pages.invites.copyHandoffWhatsApp()">📋 نسخ قائمة الدفعات لقروب التنسيق</button>
              <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.invites.exportHandoffTXT()">📄 تحميل ملف نصي (TXT)</button>
            </div>
            <select style="width:auto;padding:6px 10px;" onchange="PM.pages.invites.setHandoffFilter(this.value)">
              <option value="all" ${handoffFilter === 'all' ? 'selected' : ''}>الكل (بدون إيميل + متعطل)</option>
              <option value="noemail" ${handoffFilter === 'noemail' ? 'selected' : ''}>بدون إيميل فقط</option>
              <option value="failed" ${handoffFilter === 'failed' ? 'selected' : ''}>إيميلات متعطلة فقط</option>
            </select>
          </div>
          <div class="table-wrap"><table><thead><tr><th>تم؟</th><th>#</th><th>الاسم</th><th>الهاتف</th><th>الدولي</th><th>السبب</th><th>الدفعة</th><th>واتساب</th></tr></thead><tbody>
            ${list.length ? list.map((p, i) => `
              <tr style="${p.manualContacted ? 'opacity:0.58;' : ''}">
                <td><input type="checkbox" ${p.manualContacted ? 'checked' : ''} onchange="PM.pages.invites.toggleManual('${esc(p.id)}')" /></td>
                <td>${i + 1}</td>
                <td><b>${esc(p.name)}</b></td>
                <td dir="ltr">${esc(p.phone)}</td>
                <td dir="ltr">${p.intlPhone ? '+' + p.intlPhone : '—'}</td>
                <td>${p.category === 'noemail' ? '<span class="badge b-warn">بدون بريد</span>' : '<span class="badge b-err">بريد متعطل</span>'}</td>
                <td><span class="badge b-gold">دفعة ${Math.floor(i / 5) + 1}</span></td>
                <td>
                  <div style="display:flex;gap:4px;">
                    ${p.intlPhone ? `<a href="${buildWhatsAppDirectUrl(p)}" target="_blank" class="btn btn-emerald btn-sm">💬 واتساب</a>` : '—'}
                    <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.invites.copyOnePhone('${esc(p.phone)}')">نسخ</button>
                  </div>
                </td>
              </tr>`).join('') : '<tr><td colspan="8" style="text-align:center;padding:20px;" class="muted">لا توجد أرقام متبقية للتسليم.</td></tr>'}
          </tbody></table></div>`;
      }
      if (invTab === 'failed') {
        const list = inv.participants.filter(p => p.dispatchStatus === 'failed' && matchQ(p));
        return `
          ${list.length ? `<div style="margin-bottom:10px;text-align:left;"><button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.invites.retryAllFailed()">🔄 إعادة محاولة جميع الإيميلات الصالحة</button></div>` : ''}
          <div class="table-wrap"><table><thead><tr><th>#</th><th>الاسم</th><th>البريد المسجل</th><th>سبب الفشل</th><th>إجراء</th></tr></thead><tbody>
            ${list.length ? list.map((p, i) => `
              <tr>
                <td>${i + 1}</td><td><b>${esc(p.name)}</b></td><td dir="ltr" style="color:#fca5a5;">${esc(p.email)}</td><td>${esc(p.errorReason)}</td>
                <td><button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.invites.fixEmail('${esc(p.id)}')">✏️ تصحيح البريد وإعادة الإرسال</button></td>
              </tr>`).join('') : '<tr><td colspan="5" style="text-align:center;padding:20px;" class="muted">لا توجد إيميلات فاشلة.</td></tr>'}
          </tbody></table></div>`;
      }
      return `<div id="inv-cloud-logs"><div style="text-align:center;padding:20px;"><span class="spinner"></span></div></div>`;
    },
    setTab(t) { invTab = t; PM.navigate('invites'); },
    setHandoffFilter(f) { handoffFilter = f; const b = document.getElementById('inv-tab-body'); if (b) b.innerHTML = this.renderInvTab(); },
    toggleFailover(v) { inv.autoFailover = v; saveLocal(); },
    toggleManual(id) {
      const p = inv.participants.find(x => x.id === id);
      if (!p) return;
      p.manualContacted = !p.manualContacted;
      saveLocal();
      const b = document.getElementById('inv-tab-body');
      if (b) b.innerHTML = this.renderInvTab();
    },
    copyOnePhone(ph) { copyText(ph, 'تم نسخ الرقم: ' + ph); },
    syncFields() {
      inv.wsTitle = document.getElementById('inv-ws-title').value;
      inv.wsTime = document.getElementById('inv-ws-time').value;
      inv.wsTrainer = document.getElementById('inv-ws-trainer').value;
      inv.waLink = document.getElementById('inv-wa-link').value;
      inv.subject = document.getElementById('inv-subject').value;
      inv.body = document.getElementById('inv-body').value;
      inv.delayMs = Number(document.getElementById('inv-delay').value || 1000);
      saveLocal();

      const firstV = inv.participants.find(p => p.category === 'valid');
      const pName = firstV ? firstV.name : 'سارة محمود العبدالله';
      const ps = document.getElementById('inv-prev-sub'); if (ps) ps.textContent = inv.subject;
      const pb = document.getElementById('inv-prev-body'); if (pb) pb.textContent = personalize(inv.body, pName);
    },
    pickWs(wsId) {
      const w = state.workshops.find(x => x.wsId === wsId);
      if (!w) return;
      inv.wsId = w.wsId;
      inv.wsTitle = w.title;
      inv.wsTime = w.date + ' (' + (w.time || '') + ')';
      inv.wsTrainer = w.trainerName + (w.coTrainerName ? ' و ' + w.coTrainerName : '');
      inv.waLink = w.whatsappLink || inv.waLink;
      saveLocal();
      PM.navigate('invites');
    },
    insertTok(tok) {
      const ta = document.getElementById('inv-body');
      if (!ta) return;
      const s = ta.selectionStart, e = ta.selectionEnd;
      ta.value = ta.value.slice(0, s) + tok + ta.value.slice(e);
      this.syncFields();
      ta.focus();
    },
    handleFile(evt) {
      const file = evt.target.files[0];
      evt.target.value = '';
      if (file) this.processExcelFile(file);
    },
    processExcelFile(file) {
      const isCsv = /\.csv$/i.test(file.name);
      const r = new FileReader();
      r.onload = (e) => {
        try {
          let rows = [];
          if (typeof XLSX !== 'undefined') {
            const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
            rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
          } else if (isCsv) {
            const dec = new TextDecoder('utf-8');
            rows = parseCsvFallback(dec.decode(new Uint8Array(e.target.result)));
          } else {
            toast('مكتبة Excel غير محمّلة حالياً — استخدم ملف CSV أو اتصل بالإنترنت.', 'warn');
            return;
          }
          if (!rows.length) { toast('الملف فارغ.', 'warn'); return; }
          inv.rawRows = rows;
          inv.headers = Object.keys(rows[0]);
          inv.colMap = { name: '', email: '', phone: '' };
          saveLocal();
          PM.navigate('invites');
          setTimeout(() => this.reparse(), 60);
        } catch (err) { toast('خطأ في قراءة الملف: ' + err.message, 'err'); }
      };
      r.readAsArrayBuffer(file);
    },
    reparse() {
      if (!inv.rawRows.length) return;
      const cN = document.getElementById('inv-c-name')?.value || inv.colMap.name || inv.headers[0] || '';
      const cE = document.getElementById('inv-c-email')?.value || inv.colMap.email || '';
      const cP = document.getElementById('inv-c-phone')?.value || inv.colMap.phone || '';
      inv.colMap = { name: cN, email: cE, phone: cP };

      const seenEmails = {};
      let dupCount = 0;
      inv.participants = [];
      inv.rawRows.forEach((row, idx) => {
        const name = stripBidi(cN ? (row[cN] || '') : '').trim() || ('مشارك #' + (idx + 1));
        const em = stripBidi(cE ? (row[cE] || '') : '').trim().toLowerCase().replace(/\s+/g, '');
        const ph = stripBidi(cP ? (row[cP] || '') : '').trim();
        const empty = ['', '-', '—', 'بدون', 'لا يوجد', 'لايوجد', 'none', 'n/a', 'null'].includes(em);
        if (!empty && seenEmails[em]) { dupCount++; return; }
        if (!empty) seenEmails[em] = true;
        const okEmail = !empty && isValidEmail(em);
        inv.participants.push({
          id: 'P-' + (idx + 1),
          name: name,
          email: empty ? '' : em,
          phone: normPhoneDisplay(ph),
          intlPhone: formatIntlJordan(ph),
          category: empty ? 'noemail' : (okEmail ? 'valid' : 'invalid'),
          dispatchStatus: empty ? 'noemail' : (okEmail ? 'pending' : 'failed'),
          senderUsed: '',
          errorReason: (!empty && !okEmail) ? 'صيغة بريد غير صالحة' : '',
          timestamp: '',
          manualContacted: false
        });
      });
      saveLocal();
      toast('تم استيراد وفرز ' + inv.participants.length + ' مشاركاً' + (dupCount ? ' (استُبعد ' + dupCount + ' مكرر)' : '') + ' ✅', 'ok');
      PM.navigate('invites');
    },
    async checkQuotas() {
      try {
        const res = await api('getMailQuota', {});
        inv.primaryQuota = res.remainingDailyQuota;
        if (res.account) inv.primaryEmail = res.account;
      } catch (e) {}
      for (const r of inv.relays) {
        if (!r.webhookUrl) continue;
        try {
          const resp = await fetch(r.webhookUrl, { method: 'POST', body: JSON.stringify({ action: 'checkQuota' }) });
          const j = await resp.json();
          if (j.ok) { r.liveQuota = j.quota; if (j.account) r.email = j.account; }
        } catch (e) { r.liveQuota = 'خطأ اتصال'; }
      }
      saveLocal();
      toast('تم تحديث أرصدة الإرسال اليومية ✅', 'ok');
      PM.navigate('invites');
    },
    activatePrimary() {
      inv.primaryStatus = 'active';
      inv.relays.forEach(r => { if (r.status === 'active') r.status = 'backup'; });
      saveLocal();
      PM.navigate('invites');
    },
    activateRelay(idx) {
      inv.primaryStatus = 'backup';
      inv.relays.forEach((r, i) => { r.status = (i === idx) ? 'active' : (r.status === 'banned' ? 'banned' : 'backup'); });
      saveLocal();
      PM.navigate('invites');
    },
    openAddRelayModal() {
      PM.openModal(`
        <h3 class="card-title">➕ ربط حساب Gmail احتياطي (Auto-Failover)</h3>
        <form onsubmit="PM.pages.invites.saveRelay(event)">
          <div class="field"><label>تسمية الحساب</label><input type="text" id="rl-lbl" required placeholder="حساب التنسيق الاحتياطي" /></div>
          <div class="field"><label>البريد الإلكتروني</label><input type="email" id="rl-em" required dir="ltr" /></div>
          <div class="field"><label>الحد اليومي</label><input type="number" id="rl-lim" value="95" min="1" max="1500" /></div>
          <div class="field"><label>رابط Apps Script (/exec)</label><input type="url" id="rl-url" required dir="ltr" placeholder="https://script.google.com/macros/s/.../exec" /></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-gold">حفظ الحساب</button>
          </div>
        </form>
      `);
    },
    async saveRelay(e) {
      e.preventDefault();
      inv.relays.push({
        id: 'RL-' + Date.now(),
        label: document.getElementById('rl-lbl').value.trim(),
        email: document.getElementById('rl-em').value.trim(),
        limit: Number(document.getElementById('rl-lim').value || 95),
        webhookUrl: document.getElementById('rl-url').value.trim(),
        sentCount: 0,
        status: 'backup'
      });
      saveLocal();
      if (state.settings) state.settings.INVITES_RELAY_URLS = JSON.stringify(inv.relays);
      try { await api('updateSettings', { INVITES_RELAY_URLS: JSON.stringify(inv.relays) }); } catch (err) {}
      PM.closeModal();
      PM.navigate('invites');
    },
    async deleteRelay(idx) {
      inv.relays.splice(idx, 1);
      saveLocal();
      if (state.settings) state.settings.INVITES_RELAY_URLS = JSON.stringify(inv.relays);
      try { await api('updateSettings', { INVITES_RELAY_URLS: JSON.stringify(inv.relays) }); } catch (err) {}
      PM.navigate('invites');
    },
    openRelayCodeModal() {
      const code = [
        'function doPost(e) {',
        '  try {',
        '    var d = JSON.parse(e.postData.contents || "{}");',
        '    var acc = Session.getActiveUser().getEmail() || "BACKUP_GMAIL";',
        '    var left = MailApp.getRemainingDailyQuota();',
        '    if (d.action === "checkQuota") {',
        '      return ContentService.createTextOutput(JSON.stringify({ ok: true, quota: left, account: acc })).setMimeType(ContentService.MimeType.JSON);',
        '    }',
        '    if (left <= 1) {',
        '      return ContentService.createTextOutput(JSON.stringify({ ok: false, quotaExceeded: true, error: "انتهى الحد اليومي" })).setMimeType(ContentService.MimeType.JSON);',
        '    }',
        '    MailApp.sendEmail({ to: d.to, name: d.senderName || "مبادرة PARAMIND", subject: d.subject, body: d.plainBody || "", htmlBody: d.htmlBody });',
        '    return ContentService.createTextOutput(JSON.stringify({ ok: true, account: acc, remaining: MailApp.getRemainingDailyQuota() })).setMimeType(ContentService.MimeType.JSON);',
        '  } catch (err) {',
        '    var msg = String(err);',
        '    var q = msg.toLowerCase().indexOf("limit") !== -1 || msg.toLowerCase().indexOf("quota") !== -1;',
        '    return ContentService.createTextOutput(JSON.stringify({ ok: false, quotaExceeded: q, error: msg })).setMimeType(ContentService.MimeType.JSON);',
        '  }',
        '}'
      ].join('\n');

      this._relayCode = code;
      PM.openModal(`
        <h3 class="card-title">🔗 كود ربط حساب Gmail احتياطي للإرسال</h3>
        <p class="muted">انشره في حساب Gmail الاحتياطي كـ Web App (Execute as: Me, Anyone) والصق رابط /exec في «إضافة حساب احتياطي».</p>
        <pre dir="ltr" style="background:#0b0416;padding:12px;border-radius:10px;font-size:11.5px;overflow:auto;color:#6ee7b7;">${esc(code)}</pre>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-gold" onclick="PM.pages.invites.copyRelayCode()">📋 نسخ الكود</button>
          <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إغلاق</button>
        </div>
      `);
    },
    copyRelayCode() {
      copyText(this._relayCode || '', 'تم نسخ كود الربط الاحتياطي بنجاح ✅');
    },
    restoreAccounts() {
      inv.primaryStatus = 'active';
      inv.primarySent = 0;
      inv.relays.forEach(r => { r.status = 'backup'; r.sentCount = 0; });
      saveLocal();
      toast('تم تصفير عدادات اليوم وتنشيط جميع الحسابات.', 'ok');
      PM.navigate('invites');
    },
    clearParticipants() {
      if (!confirm('مسح قائمة المشاركين لبدء ورشة جديدة؟')) return;
      isSending = false;
      isPaused = false;
      inv.participants = []; inv.rawRows = []; inv.headers = [];
      inv.colMap = { name: '', email: '', phone: '' };
      saveLocal();
      PM.navigate('invites');
    },
    async sendTest() {
      const to = prompt('أدخل بريدك الإلكتروني لاستلام الرسالة التجريبية:', state.currentUser.email || '');
      if (!to || !isValidEmail(to)) {
        if (to !== null) toast('صيغة البريد غير صحيحة.', 'warn');
        return;
      }
      try {
        const res = await api('sendInviteEmail', {
          wsId: inv.wsId,
          recipientEmail: stripBidi(to).trim(),
          recipientName: state.currentUser.name,
          subject: '[تجريبي] ' + inv.subject,
          plainBody: personalize(inv.body, state.currentUser.name),
          htmlBody: buildEmailHtml(state.currentUser.name)
        });
        toast(res.sent ? 'تم إرسال الرسالة التجريبية بنجاح ✅' : (res.error || 'تعذر الإرسال'), res.sent ? 'ok' : 'err');
      } catch (e) { toast(e.message, 'err'); }
    },
    startDispatch() {
      if (!inv.wsTitle || !inv.waLink) { toast('أدخل عنوان الورشة ورابط الواتساب أولاً.', 'warn'); return; }
      const pending = inv.participants.filter(p => p.category === 'valid' && p.dispatchStatus === 'pending');
      if (!pending.length) { toast('لا يوجد مشاركون بانتظار الإرسال.', 'info'); return; }
      isSending = true;
      isPaused = false;
      const btnStart = document.getElementById('btn-inv-start');
      const btnPause = document.getElementById('btn-inv-pause');
      if (btnStart) btnStart.disabled = true;
      if (btnPause) { btnPause.classList.remove('hidden'); btnPause.textContent = '⏸️ إيقاف مؤقت'; }
      this.processQueue();
    },
    togglePause() {
      isPaused = !isPaused;
      const btnPause = document.getElementById('btn-inv-pause');
      if (btnPause) btnPause.textContent = isPaused ? '▶️ استئناف' : '⏸️ إيقاف مؤقت';
      if (!isPaused) this.processQueue();
    },
    async processQueue() {
      if (!isSending || isPaused) return;
      const allV = inv.participants.filter(p => p.category === 'valid');
      const rem = allV.filter(p => p.dispatchStatus === 'pending');

      if (!rem.length) {
        isSending = false;
        const btnStart = document.getElementById('btn-inv-start');
        const btnPause = document.getElementById('btn-inv-pause');
        const bar = document.getElementById('inv-prog-bar');
        const pctEl = document.getElementById('inv-prog-pct');
        const txtEl = document.getElementById('inv-prog-txt');
        if (btnStart) btnStart.disabled = false;
        if (btnPause) btnPause.classList.add('hidden');
        if (bar) bar.style.width = '100%';
        if (pctEl) pctEl.textContent = '100%';
        if (txtEl) txtEl.textContent = '✅ اكتمل الإرسال وتحديث قوائم التسليم!';
        saveLocal();
        updateLiveCounters();
        api('syncInvites', { wsId: inv.wsId, lastIndex: allV.length, dailyCounts: { primary: inv.primarySent } }).catch(() => {});
        toast('اكتمل الإرسال الجماعي بنجاح ✅', 'ok');
        if (state.activeTab === 'invites') PM.navigate('invites');
        return;
      }

      const target = rem[0];
      const pct = Math.round(((allV.length - rem.length) / allV.length) * 100);
      const bar = document.getElementById('inv-prog-bar'); if (bar) bar.style.width = pct + '%';
      const pctEl = document.getElementById('inv-prog-pct'); if (pctEl) pctEl.textContent = pct + '%';
      const txtEl = document.getElementById('inv-prog-txt'); if (txtEl) txtEl.textContent = '⏳ جارٍ الإرسال إلى: ' + target.name;

      let delivered = false;
      let errMsg = '';

      while (!delivered) {
        const sender = getActiveSender();
        if (!sender) { errMsg = 'انتهى الرصيد اليومي لجميع الحسابات المربوطة'; break; }

        try {
          if (sender.isPrimary) {
            const res = await api('sendInviteEmail', {
              wsId: inv.wsId,
              recipientEmail: target.email,
              recipientName: target.name,
              subject: inv.subject,
              plainBody: personalize(inv.body, target.name),
              htmlBody: buildEmailHtml(target.name)
            });
            if (res.sent) {
              delivered = true;
              inv.primarySent++;
              target.senderUsed = res.account || sender.email;
            } else if (res.quotaExceeded) {
              inv.primaryStatus = 'banned';
              if (!inv.autoFailover) { errMsg = res.error; break; }
            } else {
              errMsg = res.error || 'فشل الإرسال';
              break;
            }
          } else {
            const resp = await fetch(sender.webhookUrl, {
              method: 'POST',
              body: JSON.stringify({
                to: target.email,
                subject: inv.subject,
                plainBody: personalize(inv.body, target.name),
                htmlBody: buildEmailHtml(target.name),
                senderName: 'مبادرة PARAMIND'
              })
            });
            const rJson = await resp.json();
            if (rJson.ok) {
              delivered = true;
              const rl = inv.relays.find(x => x.id === sender.id);
              if (rl) rl.sentCount++;
              target.senderUsed = rJson.account || sender.email;
              api('logInviteMail', {
                wsId: inv.wsId,
                recipientEmail: target.email,
                recipientName: target.name,
                senderAccount: target.senderUsed,
                status: 'SENT'
              }).catch(() => {});
            } else if (rJson.quotaExceeded) {
              const rl = inv.relays.find(x => x.id === sender.id);
              if (rl) rl.status = 'banned';
              if (!inv.autoFailover) { errMsg = rJson.error; break; }
            } else {
              errMsg = rJson.error || 'فشل في الخادم الاحتياطي';
              break;
            }
          }
        } catch (err) {
          errMsg = err.message;
          break;
        }
      }

      if (delivered) {
        target.dispatchStatus = 'sent';
        target.timestamp = new Date().toLocaleTimeString('ar-JO');
      } else {
        target.dispatchStatus = 'failed';
        target.errorReason = errMsg;
      }

      saveLocal();
      updateLiveCounters();
      const body = document.getElementById('inv-tab-body');
      if (body && invTab !== 'logs') body.innerHTML = this.renderInvTab();

      setTimeout(() => this.processQueue(), inv.delayMs || 1000);
    },
    fixEmail(id) {
      const p = inv.participants.find(x => x.id === id);
      if (!p) return;
      const upd = prompt('تصحيح البريد الإلكتروني للمشارك (' + p.name + '):', p.email);
      if (upd === null) return;
      const clean = stripBidi(upd).trim().toLowerCase();
      if (!isValidEmail(clean)) { toast('صيغة البريد غير صحيحة.', 'warn'); return; }
      p.email = clean;
      p.category = 'valid';
      p.dispatchStatus = 'pending';
      p.errorReason = '';
      saveLocal();
      this.startDispatch();
    },
    retryAllFailed() {
      const retryable = inv.participants.filter(p => p.dispatchStatus === 'failed' && isValidEmail(p.email));
      if (!retryable.length) { toast('لا توجد إيميلات صالحة الصيغة لإعادة إرسالها.', 'info'); return; }
      retryable.forEach(p => { p.dispatchStatus = 'pending'; p.errorReason = ''; });
      saveLocal();
      this.startDispatch();
    },
    exportHandoffExcel() {
      const list = getFilteredHandoff();
      if (!list.length) { toast('القائمة فارغة.', 'warn'); return; }
      const rows = list.map((p, i) => ({
        '#': i + 1,
        'الدفعة (5 أرقام = 1 نقطة)': 'الدفعة ' + (Math.floor(i / 5) + 1),
        'الاسم الكامل': p.name,
        'الهاتف المحلي': p.phone,
        'الصيغة الدولية': p.intlPhone ? '+' + p.intlPhone : '',
        'السبب': p.category === 'noemail' ? 'بدون بريد إلكتروني' : 'بريد متعطل',
        'تم التواصل': p.manualContacted ? 'نعم' : 'لا'
      }));
      exportExcelSheets('Paramind_Handoff_' + (inv.wsId || 'List') + '.xlsx', [{ name: 'تسليم التنسيق', rows }]);
    },
    exportHandoffVCF() {
      const list = getFilteredHandoff().filter(p => p.intlPhone);
      if (!list.length) { toast('لا توجد أرقام دولية صالحة.', 'warn'); return; }
      const vcf = list.map((p, i) => `BEGIN:VCARD\r\nVERSION:3.0\r\nFN:PARAMIND - ${p.name} (دفعة ${Math.floor(i / 5) + 1})\r\nTEL;TYPE=CELL:+${p.intlPhone}\r\nEND:VCARD`).join('\r\n');
      triggerBlobDownload(new Blob(['\uFEFF' + vcf], { type: 'text/vcard;charset=utf-8' }), 'Paramind_Contacts.vcf');
    },
    copyHandoffWhatsApp() {
      const list = getFilteredHandoff();
      if (!list.length) { toast('القائمة فارغة.', 'warn'); return; }
      const lines = ['📋 *قائمة الإضافة اليدوية — ' + inv.wsTitle + '*', 'الرابط: ' + inv.waLink];
      for (let i = 0; i < list.length; i += 5) {
        lines.push('\n🔹 *الدفعة ' + (Math.floor(i / 5) + 1) + ':*');
        list.slice(i, i + 5).forEach((p, idx) => lines.push(`${i + idx + 1}. ${p.name} — ${p.phone}`));
      }
      copyText(lines.join('\n'), 'تم نسخ قائمة الدفعات لقروب التنسيق ✅');
    },
    exportHandoffTXT() {
      const list = getFilteredHandoff();
      if (!list.length) { toast('القائمة فارغة.', 'warn'); return; }
      let txt = 'قائمة الأرقام المتبقية - ' + inv.wsTitle + '\n================\n';
      for (let i = 0; i < list.length; i += 5) {
        txt += '\n--- الدفعة ' + (Math.floor(i / 5) + 1) + ' ---\n';
        list.slice(i, i + 5).forEach((p, idx) => { txt += `${i + idx + 1}. ${p.name} | ${p.phone}\n`; });
      }
      triggerBlobDownload(new Blob(['\uFEFF' + txt], { type: 'text/plain;charset=utf-8' }), 'Paramind_Handoff.txt');
    },
    async loadCloudLogs() {
      const box = document.getElementById('inv-cloud-logs');
      if (!box) return;
      try {
        logsCache = await loadModule('MAIL_LOGS', true);
        box.innerHTML = `<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>الورشة</th><th>المستلم</th><th>البريد</th><th>الحساب المرسل</th><th>الحالة</th></tr></thead><tbody>
          ${logsCache.length ? logsCache.slice(0, 120).map(l => `<tr><td dir="ltr">${esc(String(l.sentAt || '').slice(0, 16))}</td><td class="mono">${esc(l.wsId)}</td><td>${esc(l.recipientName)}</td><td dir="ltr">${esc(l.recipientEmail)}</td><td dir="ltr">${esc(l.senderAccount)}</td><td><span class="badge ${l.status === 'SENT' ? 'b-ok' : 'b-err'}">${esc(l.status)}</span></td></tr>`).join('') : '<tr><td colspan="6" style="text-align:center;padding:20px;" class="muted">لا توجد سجلات بعد.</td></tr>'}
        </tbody></table></div>`;
      } catch (e) { box.innerHTML = `<div class="badge b-err">${esc(e.message)}</div>`; }
    }
  });
})();