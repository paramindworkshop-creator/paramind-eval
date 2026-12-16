// ============================================================================
// PARAMIND OS v5.1.0 — mod_core.js
// النواة: Session Token، API Client، فرض تغيير الرمز، التنقل، الصلاحيات، والطباعة
// ============================================================================

window.PM = (function () {
  const TOKEN_KEY = 'paramind_os_v5_token';
  let deferredPrompt = null;

  const state = {
    sessionToken: '',
    currentUser: null,
    permissions: { roleTitleAr: '', flags: {}, capabilitiesAr: [] },
    restoringSession: false,
    settings: {},
    constants: {
      departments: [],
      tracks: [],
      workshopKinds: {},
      certificateTypes: {},
      archiveScopes: {},
      governanceRules: {}
    },
    lightUsers: [],
    notifications: [],
    unreadNotifCount: 0,
    adminMessages: [],
    signatures: {},
    cache: {},
    activeTab: 'profile',
    serverDate: '',
    currentMonth: ''
  };

  const pages = {};

  function registerPage(id, meta) {
    pages[id] = meta;
  }

  function esc(str) {
    return String(str !== undefined && str !== null ? str : '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isSafeHttpUrl(url) {
    return /^https?:\/\/.+/i.test(String(url || '').trim());
  }

  function toast(msg, type) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const div = document.createElement('div');
    div.className = 'toast-item ' + (type || 'info');
    div.innerHTML =
      '<span>' + esc(msg) + '</span>' +
      '<button type="button" aria-label="إغلاق" style="background:none;border:none;color:#fff;cursor:pointer;font-weight:900;font-size:15px;padding:0 4px;" onclick="this.parentElement.remove()">✕</button>';
    root.appendChild(div);
    setTimeout(() => {
      if (div.parentElement) div.remove();
    }, 4800);
  }

  function openModal(html) {
    const root = document.getElementById('modal-root');
    const body = document.getElementById('modal-body');
    if (!root || !body) return;
    body.innerHTML = html;
    root.classList.remove('hidden');
    body.scrollTop = 0;
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) root.classList.add('hidden');
  }

  function copyText(text, okMsg) {
    const str = String(text || '');
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        toast(okMsg || 'تم النسخ ✅', 'ok');
      } catch (e) {
        toast('تعذر النسخ التلقائي.', 'warn');
      }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(str).then(() => toast(okMsg || 'تم النسخ ✅', 'ok')).catch(fallback);
    } else {
      fallback();
    }
  }

  function getGasUrl() {
    const cfg = window.PARAMIND_CONFIG || {};
    const url = String(cfg.GAS_URL || '').trim();
    if (!url || url.indexOf('https://script.google.com') !== 0) {
      throw new Error('يرجى ضبط رابط /exec الصحيح داخل ملف config.js أولاً.');
    }
    return url;
  }

  function saveTokenStorage(token, rememberMe) {
    state.sessionToken = token || '';
    try {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
      if (token) {
        if (rememberMe !== false) localStorage.setItem(TOKEN_KEY, token);
        else sessionStorage.setItem(TOKEN_KEY, token);
      }
    } catch (e) {}
  }

  function loadStoredToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || '';
    } catch (e) {
      return '';
    }
  }

  async function api(action, payload) {
    const url = getGasUrl();
    const badge = document.getElementById('cloud-status-badge');
    if (badge) {
      badge.className = 'badge b-warn topbar-hide-sm';
      badge.textContent = '↻ جارٍ المزامنة...';
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        body: JSON.stringify({
          action: action,
          sessionToken: state.sessionToken || '',
          payload: payload || {}
        })
      });

      const rawText = await res.text();
      let json;
      try {
        json = JSON.parse(rawText);
      } catch (e) {
        const isHtml = rawText.trim().startsWith('<') || rawText.toLowerCase().includes('<!doctype');
        throw new Error(
          isHtml
            ? 'استجاب خادم Google بصفحة HTML بدلاً من JSON (تحقق من رابط /exec في config.js ومن صلاحية النشر Anyone).'
            : ('استجابة غير متوقعة من الخادم (' + res.status + ').')
        );
      }

      if (badge) {
        badge.className = 'badge b-ok topbar-hide-sm';
        badge.textContent = '● متصل';
      }

      if (!json.ok && !json.success) {
        if (json.code === 'UNAUTHORIZED' || json.code === 'ACCOUNT_DISABLED') {
          if (state.currentUser) {
            toast(json.error || 'انتهت الجلسة، يرجى الدخول مجدداً.', 'warn');
            logout(true);
          }
        } else if (json.code === 'MUST_CHANGE_PIN') {
          if (pages.profile && typeof pages.profile.openCredsModal === 'function') {
            setTimeout(() => pages.profile.openCredsModal(true), 80);
          }
        }
        throw new Error(json.error || 'فشل تنفيذ العملية على الخادم.');
      }

      if (json.sessionToken && action !== 'login') {
        saveTokenStorage(json.sessionToken, Boolean(localStorage.getItem(TOKEN_KEY)));
      }
      return json;
    } catch (err) {
      if (badge) {
        badge.className = 'badge b-err topbar-hide-sm';
        badge.textContent = '⚠ خطأ اتصال';
      }
      throw err;
    }
  }

  async function verifyCertPublic(serial) {
    const url = getGasUrl() + '?action=verifyCert&serial=' + encodeURIComponent(serial || '');
    const res = await fetch(url);
    const txt = await res.text();
    try {
      return JSON.parse(txt);
    } catch (e) {
      throw new Error('تعذر قراءة نتيجة التحقق من السيرفر.');
    }
  }

  function applyBootstrap(data) {
    state.currentUser = data.user || data.currentUser;
    state.permissions = data.permissions || { roleTitleAr: '', flags: {}, capabilitiesAr: [] };
    state.settings = data.settings || {};
    state.constants = data.constants || state.constants;
    state.lightUsers = data.lightUsers || [];
    state.notifications = data.notifications || [];
    state.unreadNotifCount = Number(data.unreadNotifCount || 0);
    state.adminMessages = data.adminMessages || [];
    state.signatures = data.signatures || {};
    state.serverDate = data.serverDate || new Date().toISOString().slice(0, 10);
    state.currentMonth = data.currentMonth || state.serverDate.slice(0, 7);
    state.cache = {};
  }

  async function syncNow(showToastMsg) {
    if (!state.sessionToken) return;
    try {
      const res = await api('bootstrap', {});
      applyBootstrap(res);
      renderShell();
      if (showToastMsg) toast('تمت المزامنة مع السحابة بنجاح ✅', 'ok');
    } catch (err) {
      toast('تعذر المزامنة: ' + err.message, 'err');
    }
  }

  async function loadModule(modName, params, force) {
    const key = modName + ':' + JSON.stringify(params || {});
    if (!force && state.cache[key]) return state.cache[key];
    const res = await api('getModuleData', { module: modName, params: params || {} });
    state.cache[key] = res;
    return res;
  }

  function flags() {
    return (state.permissions && state.permissions.flags) || {};
  }

  function isDemo() {
    return Boolean(flags().isDemo);
  }

  function getUser(uid) {
    const k = String(uid || '').trim().toUpperCase();
    return state.lightUsers.find((u) => String(u.uid).toUpperCase() === k) || null;
  }

  function getUserName(uid) {
    const u = getUser(uid);
    return u ? u.fullName : (uid || '—');
  }

  function getSignatureUrl(uid) {
    const k = String(uid || '').trim().toUpperCase();
    if (state.signatures[k] && state.signatures[k].dataUrl) return state.signatures[k].dataUrl;
    const fb = window.PARAMIND_SIGNATURES || {};
    if (k === 'AP-001' && fb.alaa) return fb.alaa;
    if (k === 'AP-002' && fb.aseel) return fb.aseel;
    if (k === 'AP-006' && fb.marwa) return fb.marwa;
    return '';
  }

  function can(tabId) {
    const u = state.currentUser;
    if (!u) return false;
    const f = flags();
    switch (tabId) {
      case 'profile': return true;
      case 'workshops': return true;
      case 'tasks_meetings': return true;
      case 'workshop_eval': return Boolean(f.canSubmitWorkshopEval || f.canReviewWorkshopEval || f.isTrainer || f.isDemo);
      case 'member_evals': return true;
      case 'reports_analytics': return Boolean(f.isFounder || f.isLeader || f.isMeEvaluator || f.isTrainer || f.isDemo);
      case 'points_warnings': return true;
      case 'certs_invites': return true;
      case 'growth_hub': return true;
      case 'archive_about': return true;
      case 'recruitment': return Boolean(f.canManageRecruitment);
      case 'admin_hr': return Boolean(f.isFounder || f.isLeader);
      default: return false;
    }
  }

  const NAV_GROUPS = [
    { label: 'مساحتي والتشغيل', items: ['profile', 'workshops', 'tasks_meetings'] },
    { label: 'الجودة والتقييمات', items: ['workshop_eval', 'member_evals', 'reports_analytics'] },
    { label: 'النقاط، الشهادات والدعوات', items: ['points_warnings', 'certs_invites'] },
    { label: 'المجتمع، الاستقطاب والإدارة', items: ['growth_hub', 'archive_about', 'recruitment', 'admin_hr'] }
  ];

  function updateNotifBellUI() {
    const b = document.getElementById('notif-unread-badge');
    if (!b) return;
    const cnt = Number(state.unreadNotifCount || 0);
    b.textContent = cnt > 99 ? '99+' : String(cnt);
    b.classList.toggle('hidden', cnt <= 0);
  }

  async function openNotificationsModal() {
    const list = state.notifications || [];
    openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
        <h3 class="card-title">🔔 الإشعارات والتنبيهات الفورية (${list.length})</h3>
        <div style="display:flex;gap:6px;">
          ${list.length && !isDemo() ? `<button type="button" class="btn btn-emerald btn-sm" onclick="PM.markAllNotifsRead()">✓ تحديد الكل كمقروء</button>` : ''}
          <button type="button" class="btn btn-outline btn-sm" onclick="PM.closeModal()">إغلاق</button>
        </div>
      </div>
      ${list.length ? `
        <div style="display:flex;flex-direction:column;gap:8px;max-height:65dvh;overflow-y:auto;-webkit-overflow-scrolling:touch;">
          ${list.map((n) => `
            <div class="card" style="margin:0;padding:12px 14px;border-color:${n.isRead ? 'var(--border-soft)' : 'var(--gold)'};background:${n.isRead ? 'rgba(11,4,22,0.45)' : 'rgba(212,175,55,0.1)'};">
              <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <strong style="color:${n.isRead ? '#e2e8f0' : 'var(--gold-light)'};font-size:13px;">${esc(n.title)}</strong>
                <span class="muted" style="font-size:11px;" dir="ltr">${esc(String(n.createdAt || '').slice(0, 16).replace('T', ' '))}</span>
              </div>
              <div class="muted" style="margin-top:4px;white-space:pre-line;">${esc(n.body)}</div>
            </div>`).join('')}
        </div>
      ` : '<p class="muted" style="text-align:center;padding:24px;">لا توجد إشعارات حالياً ✨</p>'}
    `);
  }

  async function markAllNotifsRead() {
    try {
      await api('markNotificationsRead', { notifId: 'ALL' });
      state.notifications.forEach((n) => { n.isRead = true; });
      state.unreadNotifCount = 0;
      updateNotifBellUI();
      openNotificationsModal();
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  function resizeImageDataUrl(dataUrl, maxW, maxH, cb) {
    const img = new Image();
    img.onload = () => {
      const r = Math.min(maxW / img.width, maxH / img.height, 1);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * r));
      c.height = Math.max(1, Math.round(img.height * r));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      cb(c.toDataURL('image/png'));
    };
    img.onerror = () => cb(dataUrl);
    img.src = dataUrl;
  }

  function parseExcelFile(file, cb) {
    if (typeof XLSX === 'undefined') {
      toast('مكتبة Excel قيد التحميل، أعد المحاولة بعد لحظة.', 'warn');
      return;
    }
    const r = new FileReader();
    r.onload = (e) => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
        cb(null, rows);
      } catch (err) {
        cb(err);
      }
    };
    r.onerror = () => cb(new Error('تعذر قراءة الملف من الجهاز.'));
    r.readAsArrayBuffer(file);
  }

  function exportExcelSheets(filename, sheets) {
    if (typeof XLSX === 'undefined') {
      toast('مكتبة Excel قيد التحميل.', 'warn');
      return;
    }
    const wb = XLSX.utils.book_new();
    sheets.forEach((s) => {
      const ws = XLSX.utils.json_to_sheet(s.rows && s.rows.length ? s.rows : [{ 'ملاحظة': 'لا توجد بيانات' }]);
      XLSX.utils.book_append_sheet(wb, ws, String(s.name || 'Sheet1').slice(0, 31));
    });
    XLSX.writeFile(wb, filename);
  }

  // طباعة PWA مدمجة وآمنة للآيفون والأندرويد والحاسوب
  function ensurePrintCss() {
    if (document.getElementById('pm-v5-print-css')) return;
    const st = document.createElement('style');
    st.id = 'pm-v5-print-css';
    st.textContent = `
      #pm-print-overlay { position:fixed; inset:0; z-index:960; background:#e2e8f0; color:#0f172a; overflow-y:auto; -webkit-overflow-scrolling:touch; padding:12px; direction:rtl; }
      .pm-ptbar { max-width:940px; margin:0 auto 12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:#160a2c; color:#f9df7b; padding:10px 14px; border-radius:12px; border:1px solid #d4af37; position:sticky; top:0; z-index:10; }
      .pm-psheet { max-width:940px; margin:0 auto 28px; background:#fff; border:1px solid #cbd5e1; border-radius:14px; padding:22px 24px; }
      .pm-psheet table { width:100%; border-collapse:collapse; margin:10px 0; font-size:12px; color:#0f172a; }
      .pm-psheet th { background:#160a2c; color:#f9df7b; padding:7px 8px; text-align:right; border:1px solid #311b58; }
      .pm-psheet td { padding:6px 8px; border:1px solid #cbd5e1; color:#0f172a; background:#fff; vertical-align:top; }
      .pm-psheet tr:nth-child(even) td { background:#f8fafc; }
      .pm-psec { color:#160a2c; border-right:4px solid #d4af37; padding-right:10px; margin:16px 0 8px; font-size:15px; font-weight:800; }
      @media print {
        @page { size: A4; margin: 10mm; }
        html, body { background:#fff !important; height:auto !important; overflow:visible !important; }
        #auth-screen, #app-shell, #modal-root, #toast-root, .pm-ptbar { display:none !important; }
        #pm-print-overlay { position:static !important; padding:0 !important; background:#fff !important; }
        .pm-psheet { border:none !important; padding:0 !important; margin:0 !important; max-width:100% !important; }
      }
    `;
    document.head.appendChild(st);
  }

  let _lastPrintHtml = '';
  let _lastPrintFile = 'PARAMIND_Document';

  function buildSignatureFooterHtml(mode, trainerUid, trainerName) {
    const alaa = getSignatureUrl('AP-001');
    const aseel = getSignatureUrl('AP-002');
    const chiefUid = String(state.settings.CHIEF_ME_UID || 'AP-006').toUpperCase();
    const chiefSig = getSignatureUrl(chiefUid);
    const chiefName = state.settings.CHIEF_ME_NAME || getUserName(chiefUid);
    const chiefTitle = state.settings.CHIEF_ME_TITLE || 'رئيسة قسم التقييم والمتابعة';
    const tUid = String(trainerUid || '').toUpperCase();
    const tSig = tUid ? getSignatureUrl(tUid) : '';

    const box = (n, r, sig) => `<div style="text-align:center;flex:1;min-width:150px;padding:6px;">
      <div style="height:58px;display:flex;align-items:center;justify-content:center;margin-bottom:4px;">
        ${sig ? `<img src="${sig}" style="max-height:54px;max-width:145px;object-fit:contain;" />` : '<span style="color:#64748b;font-size:11px;">(اعتماد إلكتروني موثق)</span>'}
      </div>
      <div style="border-top:1.5px solid #160a2c;padding-top:4px;font-weight:800;font-size:12px;color:#160a2c;">${esc(n)}</div>
      <div style="font-size:10.5px;color:#64748b;">${esc(r)}</div>
    </div>`;

    if (mode === 'TRI_ME') {
      return `<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:22px;padding-top:12px;border-top:2px solid #d4af37;page-break-inside:avoid;">
        ${box('علاء عمر أحمد مرزوق', 'مؤسس ومسؤول المبادرة', alaa)}
        ${box(chiefName, chiefTitle, chiefSig)}
        ${box('أسيل بهاء الدين ربيع', 'مؤسسة ومسؤولة المبادرة', aseel)}
      </div>`;
    }
    return `<div style="display:flex;flex-wrap:wrap;gap:18px;margin-top:22px;padding-top:12px;border-top:2px solid #d4af37;page-break-inside:avoid;">
      ${box('علاء عمر أحمد مرزوق', 'مؤسس المبادرة', alaa)}
      ${tSig ? box(trainerName || getUserName(tUid), 'المدرب المعتمد', tSig) : ''}
      ${box('أسيل بهاء الدين ربيع', 'مؤسسة المبادرة', aseel)}
    </div>`;
  }

  function openPrintableReport(opts) {
    ensurePrintCss();
    const metaHtml = (opts.metaPairs || []).map((p) =>
      `<div><span style="color:#64748b;font-size:11px;display:block;">${esc(p[0])}</span><strong style="color:#160a2c;font-size:12.5px;">${esc(p[1])}</strong></div>`
    ).join('');

    const inner = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;border-bottom:3px solid #d4af37;padding-bottom:10px;margin-bottom:14px;">
        <div>
          <div style="font-size:11.5px;color:#7c3aed;font-weight:800;">مبادرة PARAMIND — معرفة بلا حدود.. إنسان بلا قيود</div>
          <h1 style="margin:3px 0;font-size:19px;color:#160a2c;">${esc(opts.title)}</h1>
          <div style="font-size:12px;color:#64748b;">${esc(opts.subtitle || '')}</div>
        </div>
        <div style="font-size:11.5px;color:#64748b;">تاريخ الإصدار: <b>${esc(state.serverDate || new Date().toISOString().slice(0, 10))}</b></div>
      </div>
      ${metaHtml ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;background:#f8f5ff;border:1px solid #ddd6fe;border-radius:10px;padding:10px;margin-bottom:14px;">${metaHtml}</div>` : ''}
      ${opts.bodyHtml || ''}
      ${opts.hideSignatures ? '' : buildSignatureFooterHtml(opts.signatureMode || 'FOUNDERS_ONLY', opts.trainerUid, opts.trainerName)}
    `;

    _lastPrintFile = String(opts.title || 'PARAMIND_Report').replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '_').slice(0, 45);
    _lastPrintHtml = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"/><title>${esc(opts.title || 'PARAMIND')}</title><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap" rel="stylesheet"/><style>*{box-sizing:border-box;font-family:'Cairo',Tahoma,sans-serif;}body{margin:0;padding:18px;background:#fff;color:#0f172a;}table{width:100%;border-collapse:collapse;margin:10px 0;font-size:12px;}th{background:#160a2c;color:#f9df7b;padding:7px;text-align:right;border:1px solid #311b58;}td{padding:6px;border:1px solid #cbd5e1;}.pm-psec{color:#160a2c;border-right:4px solid #d4af37;padding-right:10px;margin:16px 0 8px;font-size:15px;font-weight:800;}</style></head><body>${inner}</body></html>`;

    let ov = document.getElementById('pm-print-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'pm-print-overlay';
      document.body.appendChild(ov);
    }
    ov.innerHTML = `
      <div class="pm-ptbar">
        <span style="font-size:12.5px;font-weight:700;">📄 معاينة الوثيقة الرسمية — اختر <b>Save as PDF</b> عند الطباعة</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-gold btn-sm" onclick="window.print()">🖨️ طباعة / PDF</button>
          <button type="button" class="btn btn-emerald btn-sm" onclick="PM.downloadPrintableHtml()">💾 حفظ HTML</button>
          <button type="button" class="btn btn-danger btn-sm" onclick="PM.closePrintableReport()">✕ إغلاق</button>
        </div>
      </div>
      <div class="pm-psheet">${inner}</div>`;
    ov.classList.remove('hidden');
  }

  function closePrintableReport() {
    document.getElementById('pm-print-overlay')?.classList.add('hidden');
  }

  function downloadPrintableHtml() {
    if (!_lastPrintHtml) return;
    const url = URL.createObjectURL(new Blob(['\uFEFF' + _lastPrintHtml], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = _lastPrintFile + '.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function renderSidebar() {
    const sb = document.getElementById('app-sidebar');
    if (!sb) return;
    const u = state.currentUser;
    let html = `
      <div class="sidebar-head">
        <img src="icon-512.png" alt="PARAMIND" onerror="this.style.display='none'" />
        <div style="min-width:0;">
          <div style="font-weight:900;font-size:14px;color:var(--gold-light);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(u.fullName)}</div>
          <div class="muted" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(u.empCode)} • ${esc(state.permissions.roleTitleAr || u.role)}</div>
        </div>
      </div>
      <nav class="sidebar-nav">
    `;
    NAV_GROUPS.forEach((g) => {
      const visible = g.items.filter((id) => can(id));
      if (!visible.length) return;
      html += `<div class="nav-group-label">${esc(g.label)}</div>`;
      visible.forEach((id) => {
        const meta = pages[id] || { title: id, icon: '📌' };
        html += `<button type="button" class="nav-item${state.activeTab === id ? ' active' : ''}" onclick="PM.navigate('${id}')">
          <span>${meta.icon || '📌'}</span><span>${esc(meta.title)}</span>
        </button>`;
      });
    });
    html += '</nav>';
    sb.innerHTML = html;
  }

  function renderMobileBottomNav() {
    const bar = document.getElementById('mobile-bottom-nav');
    if (!bar || !state.currentUser) return;
    const items = [
      { id: 'profile', icon: '🪪', label: 'ملفي' },
      { id: 'workshops', icon: '📅', label: 'الورش' },
      { id: 'tasks_meetings', icon: '📋', label: 'المهام' }
    ];
    bar.innerHTML = items.map((it) => `
      <button type="button" class="mbn-btn${state.activeTab === it.id ? ' active' : ''}" onclick="PM.navigate('${it.id}')">
        <span>${it.icon}</span><span>${it.label}</span>
      </button>
    `).join('') + `
      <button type="button" class="mbn-btn" onclick="PM.toggleSidebar(true)">
        <span>☰</span><span>المزيد</span>
      </button>`;
  }

  function navigate(tabId) {
    if (!can(tabId)) {
      toast('لا تملك صلاحية الوصول لهذا القسم.', 'warn');
      return;
    }
    state.activeTab = tabId;
    toggleSidebar(false);
    renderSidebar();
    renderMobileBottomNav();

    const box = document.getElementById('page-container');
    const mod = pages[tabId];
    if (!box) return;
    if (!mod) {
      box.innerHTML = `<div class="card"><h3 class="card-title">⏳ جاري تحميل الوحدة (${esc(tabId)})...</h3></div>`;
      return;
    }
    box.innerHTML = mod.render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (typeof mod.onMount === 'function') mod.onMount(box);
  }

  function renderShell() {
    const u = state.currentUser;
    const authEl = document.getElementById('auth-screen');
    const shellEl = document.getElementById('app-shell');

    if (!u) {
      authEl?.classList.remove('hidden');
      shellEl?.classList.add('hidden');
      if (pages._auth && authEl) {
        authEl.innerHTML = pages._auth.render();
        if (pages._auth.onMount) pages._auth.onMount(authEl);
      }
      return;
    }

    authEl?.classList.add('hidden');
    shellEl?.classList.remove('hidden');
    document.getElementById('demo-banner')?.classList.toggle('hidden', !isDemo());

    const meta = document.getElementById('topbar-user-meta');
    if (meta) meta.textContent = u.fullName + ' (' + u.empCode + ') • ' + (state.permissions.roleTitleAr || u.department);

    updateNotifBellUI();
    if (!can(state.activeTab)) state.activeTab = 'profile';
    renderSidebar();
    renderMobileBottomNav();
    navigate(state.activeTab);
  }

  function toggleSidebar(forceOpen) {
    const sb = document.getElementById('app-sidebar');
    const bd = document.getElementById('sidebar-backdrop');
    if (!sb || !bd) return;
    const open = forceOpen !== undefined ? forceOpen : !sb.classList.contains('open');
    sb.classList.toggle('open', open);
    bd.classList.toggle('hidden', !open);
  }

  function logout(silent) {
    const tok = state.sessionToken;
    if (tok && !silent) api('logout', {}).catch(() => {});
    saveTokenStorage('', true);
    state.currentUser = null;
    state.permissions = { roleTitleAr: '', flags: {}, capabilitiesAr: [] };
    state.restoringSession = false;
    state.cache = {};
    if (!silent) toast('تم تسجيل الخروج بأمان.', 'info');
    renderShell();
  }

  async function installPWA() {
    if (!deferredPrompt) {
      openModal(`
        <h3 class="card-title" style="margin-bottom:10px;">📲 تثبيت PARAMIND OS كتطبيق على جهازك</h3>
        <div class="card" style="background:rgba(11,4,22,0.7);margin-bottom:12px;">
          <strong style="color:#6ee7b7;">أندرويد وكمبيوتر (Chrome / Edge):</strong>
          <p class="muted">من قائمة المتصفح (⋮) اختر <b>تثبيت التطبيق (Install App)</b>.</p>
          <strong style="color:var(--gold-light);">آيفون وآيباد (Safari):</strong>
          <p class="muted" style="margin-bottom:0;">اضغط زر المشاركة <b>(⬆️)</b> ثم <b>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</b>.</p>
        </div>
        <div style="text-align:left;"><button type="button" class="btn btn-gold" onclick="PM.closeModal()">حسناً</button></div>
      `);
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') document.getElementById('btn-pwa-install')?.classList.add('hidden');
    deferredPrompt = null;
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closePrintableReport();
      closeModal();
      toggleSidebar(false);
    }
  });

  window.addEventListener('DOMContentLoaded', async () => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then((r) => r.update()).catch(() => {});
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      document.getElementById('btn-pwa-install')?.classList.remove('hidden');
    });

    const tok = loadStoredToken();
    if (tok) {
      state.sessionToken = tok;
      state.restoringSession = true;
      renderShell();
      try {
        const res = await api('bootstrap', {});
        state.restoringSession = false;
        applyBootstrap(res);
        renderShell();
        return;
      } catch (e) {
        state.restoringSession = false;
        saveTokenStorage('', true);
      }
    }
    renderShell();
  });

  return {
    state, pages, registerPage, esc, isSafeHttpUrl, toast, openModal, closeModal, copyText,
    saveTokenStorage, api, verifyCertPublic, applyBootstrap, syncNow, loadModule,
    flags, isDemo, can, getUser, getUserName, getSignatureUrl,
    openNotificationsModal, markAllNotifsRead, resizeImageDataUrl,
    parseExcelFile, exportExcelSheets, openPrintableReport, closePrintableReport,
    downloadPrintableHtml, navigate, renderShell, toggleSidebar, logout, installPWA
  };
})();