// ============================================================================
// PARAMIND OS v4.2 — mod_core.js (FIXED & HARDENED)
// المهمة: النواة، API Client، الصلاحيات، استعادة الجلسة، وطباعة PWA المدمجة
// ============================================================================

window.PM = (function () {
  const SESSION_KEY = 'paramind_os_v4_session';
  let deferredPrompt = null;
  let inFlightModules = {};

  const state = {
    auth: null,
    currentUser: null,
    restoringSession: false,
    users: [],
    settings: {},
    evalQuestions: [],
    workshops: [],
    workshopEvals: [],
    memberEvals: { evaluatorsPath: [], leadersPath: [] },
    leaderEvals: [],
    pointsLog: [],
    signatures: {},
    modulesCache: {},
    activeTab: 'profile',
    serverTime: ''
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

  function toast(msg, type) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const div = document.createElement('div');
    div.className = 'toast-item ' + (type || 'info');
    div.innerHTML = '<span>' + esc(msg) + '</span>' +
      '<button style="background:none;border:none;color:#fff;cursor:pointer;font-weight:900;" onclick="this.parentElement.remove()">✕</button>';
    root.appendChild(div);
    setTimeout(() => { if (div.parentElement) div.remove(); }, 4800);
  }

  function openModal(html) {
    const root = document.getElementById('modal-root');
    const body = document.getElementById('modal-body');
    if (!root || !body) return;
    body.innerHTML = html;
    root.classList.remove('hidden');
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) root.classList.add('hidden');
  }

  function getGasUrl() {
    const cfg = window.PARAMIND_CONFIG || {};
    const url = String(cfg.GAS_URL || '').trim();
    if (!url || url.indexOf('https://script.google.com') !== 0) {
      throw new Error('يرجى ضبط رابط /exec الصحيح داخل ملف config.js أولاً.');
    }
    return url;
  }

  async function api(action, payload, customAuth) {
    const url = getGasUrl();
    const badge = document.getElementById('cloud-status-badge');
    if (badge) { badge.className = 'badge b-warn'; badge.textContent = '↻ جارٍ المزامنة...'; }

    try {
      const res = await fetch(url, {
        method: 'POST',
        body: JSON.stringify({
          action: action,
          auth: customAuth || state.auth || {},
          payload: payload || {}
        })
      });

      const rawText = await res.text();
      let json;
      try {
        json = JSON.parse(rawText);
      } catch (parseErr) {
        const isHtml = rawText.trim().startsWith('<') || rawText.toLowerCase().includes('<!doctype');
        if (isHtml) {
          throw new Error('استجاب خادم Google Apps Script بصفحة HTML بدلاً من JSON (تحقق من صحة رابط /exec في config.js ومن نشر السكربت بصلاحية Anyone).');
        }
        throw new Error('استجابة غير متوقعة من الخادم (' + res.status + ').');
      }

      if (badge) { badge.className = 'badge b-ok'; badge.textContent = '● متصل بالسحابة'; }

      if (!json.ok && !json.success) {
        const err = new Error(json.error || 'فشل تنفيذ العملية على الخادم.');
        if (json.code === 'UNAUTHORIZED' || json.code === 'ACCOUNT_DISABLED') {
          err.isAuthError = true;
          if (state.currentUser) {
            toast('انتهت صلاحية الجلسة أو تم تجميد الحساب.', 'err');
            logout(true);
          }
        }
        throw err;
      }
      return json;
    } catch (err) {
      if (badge) { badge.className = 'badge b-err'; badge.textContent = '⚠ مشكلة اتصال'; }
      throw err;
    }
  }

  async function verifyCertPublic(serial) {
    const url = getGasUrl() + '?action=verifyCert&serial=' + encodeURIComponent(serial || '');
    const res = await fetch(url);
    const rawText = await res.text();
    try {
      return JSON.parse(rawText);
    } catch (e) {
      throw new Error('تعذر قراءة استجابة التحقق من الخادم (تحقق من إعدادات النشر Anyone).');
    }
  }

  function applyBootstrap(data, authObj) {
    if (authObj) state.auth = authObj;
    state.currentUser = data.currentUser;
    state.users = data.users || [];
    state.settings = data.settings || {};
    state.evalQuestions = (data.evalQuestions || []).slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    state.workshops = data.workshops || [];
    state.workshopEvals = data.workshopEvals || [];
    state.memberEvals = data.memberEvals || { evaluatorsPath: [], leadersPath: [] };
    state.leaderEvals = data.leaderEvals || [];
    state.pointsLog = data.pointsLog || [];
    state.signatures = data.signatures || {};
    state.serverTime = data.serverTime || '';
    state.modulesCache = {};
    inFlightModules = {};

    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(state.auth));
    } catch (e) {}
  }

  async function syncNow(showMessage) {
    if (!state.auth) return;
    try {
      const res = await api('bootstrap', {});
      applyBootstrap(res);
      renderShell();
      if (showMessage) toast('تمت المزامنة مع السحابة بنجاح ✅', 'ok');
    } catch (e) {
      toast('تعذر المزامنة: ' + e.message, 'err');
    }
  }

  async function loadModule(modName, forceReload) {
    const key = String(modName).toUpperCase();
    if (!forceReload && state.modulesCache[key]) return state.modulesCache[key];
    if (!forceReload && inFlightModules[key]) return inFlightModules[key];

    inFlightModules[key] = api('getModuleData', { module: key })
      .then(res => {
        state.modulesCache[key] = res.data || [];
        delete inFlightModules[key];
        return state.modulesCache[key];
      })
      .catch(err => {
        delete inFlightModules[key];
        throw err;
      });

    return inFlightModules[key];
  }

  function roleLabel(role) {
    const map = {
      FOUNDER: 'الإدارة العليا (مؤسس)',
      ME_LEADER: 'قيادة التقييم والمتابعة',
      ME_EVALUATOR: 'مقيّم جودة',
      LEADER: 'قائد / نائب قسم',
      MEMBER: 'عضو فاعل',
      VOLUNTEER: 'متطوع عام',
      TRAINER: 'مدرب معتمد'
    };
    return map[role] || role;
  }

  function can(tabId) {
    const u = state.currentUser;
    if (!u) return false;
    const r = u.role;
    const isTrainer = r === 'TRAINER' || Boolean(u.hrMeta && u.hrMeta.isTrainer);

    switch (tabId) {
      case 'profile': return true;
      case 'workshops': return true;
      case 'q_system': return r !== 'TRAINER';
      case 'workshop_eval': return ['FOUNDER', 'ME_LEADER', 'ME_EVALUATOR'].includes(r) || u.isMemberEvaluator;
      case 'reports_ai': return r === 'FOUNDER' || r === 'ME_LEADER' || isTrainer;
      case 'member_evals': return r === 'FOUNDER' || r === 'ME_LEADER' || r === 'LEADER' || (r === 'ME_EVALUATOR' && u.isMemberEvaluator === true);
      case 'leader_evals': return r === 'FOUNDER' || r === 'LEADER' || r === 'ME_LEADER';
      case 'points_warnings': return r !== 'TRAINER';
      case 'invites': return r === 'FOUNDER';
      case 'certificates': return true;
      case 'drive_complaints': return true;
      case 'admin_hr': return r === 'FOUNDER';
      default: return false;
    }
  }

  const NAV_ORDER = [
    { group: 'مساحتي والتشغيل', items: ['profile', 'workshops', 'q_system'] },
    { group: 'الجودة والتقييمات', items: ['workshop_eval', 'reports_ai', 'member_evals', 'leader_evals'] },
    { group: 'النقاط، الدعوات والشهادات', items: ['points_warnings', 'invites', 'certificates', 'drive_complaints'] },
    { group: 'الإدارة العليا والحوكمة', items: ['admin_hr'] }
  ];

  function getUser(uid) {
    if (!uid) return null;
    const norm = String(uid).trim().toUpperCase();
    return state.users.find(u => String(u.uid).toUpperCase() === norm) || null;
  }

  function getUserName(uid) {
    const u = getUser(uid);
    return u ? u.name : (uid || '—');
  }

  function getSignatureUrl(uid) {
    const key = String(uid || '').trim().toUpperCase();
    if (state.signatures[key] && state.signatures[key].dataUrl) {
      return state.signatures[key].dataUrl;
    }
    const fb = window.PARAMIND_SIGNATURES || {};
    if (key === 'AP-001' && fb.alaa) return fb.alaa;
    if (key === 'AP-002' && fb.aseel) return fb.aseel;
    if (key === 'AP-006' && fb.marwa) return fb.marwa;
    return '';
  }

  function getChiefMeInfo() {
    const uid = String(state.settings.CHIEF_ME_UID || 'AP-006').trim().toUpperCase();
    const u = getUser(uid);
    return {
      uid: uid,
      name: state.settings.CHIEF_ME_NAME || (u && u.name) || 'مروى محمود خالد ابو ربيع',
      title: state.settings.CHIEF_ME_TITLE || 'رئيس/ة قسم التقييم والمتابعة',
      sigUrl: getSignatureUrl(uid)
    };
  }

  function buildSignatureFooterHtml(mode, trainerUid, trainerName) {
    const alaaSig = getSignatureUrl('AP-001');
    const aseelSig = getSignatureUrl('AP-002');
    const chief = getChiefMeInfo();
    const tUid = String(trainerUid || '').trim().toUpperCase();
    const tSig = tUid ? getSignatureUrl(tUid) : '';

    const box = (name, roleTxt, sigData) => `
      <div style="text-align:center;flex:1;min-width:160px;padding:8px;">
        <div style="height:64px;display:flex;align-items:center;justify-content:center;margin-bottom:6px;">
          ${sigData ? `<img src="${esc(sigData)}" style="max-height:60px;max-width:155px;object-fit:contain;" />` : `<span style="color:#94a3b8;font-size:11px;">(توقيع إلكتروني معتمد)</span>`}
        </div>
        <div style="border-top:1.5px solid #2a174a;padding-top:5px;font-weight:800;font-size:12.5px;color:#1a0d30;">${esc(name)}</div>
        <div style="font-size:11px;color:#64748b;">${esc(roleTxt)}</div>
      </div>`;

    if (mode === 'TRI_ME') {
      return `<div style="display:flex;flex-wrap:wrap;gap:14px;justify-content:space-between;margin-top:26px;padding-top:14px;border-top:2px solid #d4af37;page-break-inside:avoid;">
        ${box('علاء عمر أحمد مرزوق', 'مؤسس ومسؤول المبادرة', alaaSig)}
        ${box(chief.name, chief.title, chief.sigUrl)}
        ${box('أسيل بهاء الدين ربيع', 'مؤسسة ومسؤولة المبادرة', aseelSig)}
      </div>`;
    }
    if (mode === 'CERT') {
      return `<div style="display:flex;flex-wrap:wrap;gap:14px;justify-content:space-around;margin-top:26px;padding-top:14px;border-top:2px solid #d4af37;page-break-inside:avoid;">
        ${box('علاء عمر أحمد مرزوق', 'مؤسس المبادرة', alaaSig)}
        ${tSig ? box(trainerName || getUserName(tUid), 'المدرب المعتمد للورشة', tSig) : ''}
        ${box('أسيل بهاء الدين ربيع', 'مؤسسة المبادرة', aseelSig)}
      </div>`;
    }
    return `<div style="display:flex;flex-wrap:wrap;gap:24px;justify-content:space-around;margin-top:26px;padding-top:14px;border-top:2px solid #d4af37;page-break-inside:avoid;">
      ${box('علاء عمر أحمد مرزوق', 'مؤسس ومسؤول المبادرة', alaaSig)}
      ${box('أسيل بهاء الدين ربيع', 'مؤسسة ومسؤولة المبادرة', aseelSig)}
    </div>`;
  }

  // حقن أنماط الطباعة الآمنة داخل PWA (تعمل على أندرويد وآيفون دون حظر النوافذ المنبثقة)
  function ensurePrintStyles() {
    if (document.getElementById('pm-dynamic-print-css')) return;
    const st = document.createElement('style');
    st.id = 'pm-dynamic-print-css';
    st.textContent = `
      #pm-print-overlay {
        position: fixed; inset: 0; z-index: 950; background: #e2e8f0; color: #0f172a;
        overflow-y: auto; padding: 14px; direction: rtl;
      }
      .pm-print-toolbar {
        max-width: 920px; margin: 0 auto 12px; display: flex; justify-content: space-between;
        align-items: center; flex-wrap: wrap; gap: 8px; background: #1a0d30; color: #f6d876;
        padding: 10px 14px; border-radius: 12px; border: 1px solid #d4af37; position: sticky; top: 0; z-index: 10;
      }
      .pm-doc-sheet {
        max-width: 920px; margin: 0 auto 30px; background: #ffffff; border: 1px solid #cbd5e1;
        border-radius: 14px; padding: 24px 26px; box-shadow: 0 10px 30px rgba(0,0,0,0.12);
      }
      .pm-doc-head {
        display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 10px;
        border-bottom: 3px solid #d4af37; padding-bottom: 12px; margin-bottom: 16px;
      }
      .pm-meta-grid {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 10px; background: #f8f5ff; border: 1px solid #ddd6fe; border-radius: 10px;
        padding: 12px; margin-bottom: 18px;
      }
      .pm-doc-sheet table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; color: #0f172a; }
      .pm-doc-sheet th { background: #1a0d30; color: #f6d876; padding: 8px; text-align: right; border: 1px solid #311b58; }
      .pm-doc-sheet td { padding: 7px 8px; border: 1px solid #cbd5e1; vertical-align: top; color: #0f172a; background: #fff; }
      .pm-doc-sheet tr:nth-child(even) td { background: #f8fafc; }
      .pm-doc-sheet .sec-h { color: #1a0d30; border-right: 4px solid #d4af37; padding-right: 10px; margin: 18px 0 8px; font-size: 15px; font-weight: 800; }
      @media print {
        @page { size: A4; margin: 10mm; }
        html, body { background: #ffffff !important; height: auto !important; overflow: visible !important; }
        #auth-screen, #app-shell, #modal-root, #toast-root, .pm-print-toolbar { display: none !important; }
        #pm-print-overlay { position: static !important; inset: auto !important; padding: 0 !important; background: #ffffff !important; overflow: visible !important; }
        .pm-doc-sheet { border: none !important; box-shadow: none !important; padding: 0 !important; margin: 0 !important; max-width: 100% !important; }
      }
    `;
    document.head.appendChild(st);
  }

  let _lastPrintableHtml = '';
  let _lastPrintableTitle = 'PARAMIND_Report';

  function openPrintableReport(opts) {
    ensurePrintStyles();
    const metaRows = (opts.metaPairs || []).map(p =>
      `<div><span style="color:#64748b;font-size:11px;display:block;">${esc(p[0])}</span><strong style="color:#1a0d30;font-size:13px;">${esc(p[1])}</strong></div>`
    ).join('');

    const docInner = `
      <div class="pm-doc-head">
        <div>
          <div style="font-size:12px;color:#7c3aed;font-weight:800;">مبادرة PARAMIND — معرفة بلا حدود.. إنسان بلا قيود</div>
          <h1 style="margin:3px 0;font-size:20px;color:#1a0d30;">${esc(opts.title)}</h1>
          <div style="font-size:12.5px;color:#64748b;">${esc(opts.subtitle || '')}</div>
        </div>
        <div style="text-align:left;font-size:11.5px;color:#64748b;">
          <div>تاريخ التوليد: <b>${new Date().toLocaleDateString('en-CA')}</b></div>
          <div>وثيقة إلكترونية معتمدة</div>
        </div>
      </div>
      ${metaRows ? `<div class="pm-meta-grid">${metaRows}</div>` : ''}
      ${opts.bodyHtml || ''}
      ${buildSignatureFooterHtml(opts.signatureMode || 'FOUNDERS_ONLY', opts.trainerUid, opts.trainerName)}
    `;

    _lastPrintableTitle = String(opts.title || 'PARAMIND_Report').replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '_').slice(0, 50);
    _lastPrintableHtml = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"/><title>${esc(opts.title || 'تقرير PARAMIND')}</title><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap" rel="stylesheet"/><style>*{box-sizing:border-box;font-family:'Cairo',Tahoma,Arial,sans-serif;}body{margin:0;padding:18px;background:#fff;color:#0f172a;}.pm-doc-head{display:flex;justify-content:space-between;border-bottom:3px solid #d4af37;padding-bottom:12px;margin-bottom:16px;}.pm-meta-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;background:#f8f5ff;border:1px solid #ddd6fe;border-radius:10px;padding:12px;margin-bottom:18px;}table{width:100%;border-collapse:collapse;margin:12px 0;font-size:12px;}th{background:#1a0d30;color:#f6d876;padding:8px;text-align:right;border:1px solid #311b58;}td{padding:7px 8px;border:1px solid #cbd5e1;vertical-align:top;}.sec-h{color:#1a0d30;border-right:4px solid #d4af37;padding-right:10px;margin:18px 0 8px;font-size:15px;font-weight:800;}</style></head><body>${docInner}</body></html>`;

    let overlay = document.getElementById('pm-print-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'pm-print-overlay';
      document.body.appendChild(overlay);
    }

    overlay.innerHTML = `
      <div class="pm-print-toolbar">
        <div style="font-size:12.5px;font-weight:700;">📄 معاينة الوثيقة الرسمية — اختر <b>Save as PDF</b> عند الطباعة</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-gold btn-sm" onclick="window.print()">🖨️ طباعة / حفظ PDF</button>
          <button type="button" class="btn btn-emerald btn-sm" onclick="PM.downloadPrintableHtml()">💾 حفظ ملف HTML</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="PM.openPrintablePopup()">↗️ نافذة مستقلة</button>
          <button type="button" class="btn btn-danger btn-sm" onclick="PM.closePrintableReport()">✕ إغلاق</button>
        </div>
      </div>
      <div class="pm-doc-sheet">${docInner}</div>
    `;
    overlay.classList.remove('hidden');
  }

  function closePrintableReport() {
    const overlay = document.getElementById('pm-print-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  function downloadPrintableHtml() {
    if (!_lastPrintableHtml) return;
    const blob = new Blob(['\uFEFF' + _lastPrintableHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = _lastPrintableTitle + '.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openPrintablePopup() {
    if (!_lastPrintableHtml) return;
    const w = window.open('', '_blank');
    if (!w) { toast('المتصفح يحظر النوافذ المنبثقة — استخدم زر الطباعة المباشر.', 'warn'); return; }
    w.document.open();
    w.document.write(_lastPrintableHtml);
    w.document.close();
  }

  function exportExcelSheets(filename, sheets) {
    if (typeof XLSX === 'undefined') {
      toast('مكتبة Excel قيد التحميل، حاول بعد لحظة.', 'warn');
      return;
    }
    const wb = XLSX.utils.book_new();
    sheets.forEach(s => {
      const ws = XLSX.utils.json_to_sheet(s.rows && s.rows.length ? s.rows : [{ 'ملاحظة': 'لا توجد بيانات' }]);
      XLSX.utils.book_append_sheet(wb, ws, String(s.name || 'Sheet1').slice(0, 31));
    });
    XLSX.writeFile(wb, filename);
  }

  function renderSidebar() {
    const sb = document.getElementById('app-sidebar');
    if (!sb) return;
    let html = '';
    NAV_ORDER.forEach(grp => {
      const visible = grp.items.filter(id => can(id));
      if (!visible.length) return;
      html += `<div class="nav-group-label">${esc(grp.group)}</div>`;
      visible.forEach(id => {
        const meta = pages[id] || { title: id, icon: '📌' };
        const act = state.activeTab === id ? ' active' : '';
        html += `<button class="nav-item${act}" onclick="PM.navigate('${id}')">
          <span>${meta.icon || '📌'}</span>
          <span>${esc(meta.title)}</span>
        </button>`;
      });
    });
    sb.innerHTML = html;
  }

  function navigate(tabId) {
    if (!can(tabId)) {
      toast('لا تملك صلاحية الوصول إلى هذا القسم.', 'warn');
      return;
    }
    state.activeTab = tabId;
    toggleSidebar(false);
    renderSidebar();
    const box = document.getElementById('page-container');
    const mod = pages[tabId];
    if (!box) return;
    if (!mod) {
      box.innerHTML = `<div class="card"><h3 class="card-title">⏳ هذه الصفحة (${esc(tabId)}) قيد التحميل</h3></div>`;
      return;
    }
    box.innerHTML = mod.render();
    if (typeof mod.onMount === 'function') mod.onMount(box);
  }

  function renderShell() {
    const u = state.currentUser;
    const authEl = document.getElementById('auth-screen');
    const shellEl = document.getElementById('app-shell');

    if (!u) {
      if (authEl) authEl.classList.remove('hidden');
      if (shellEl) shellEl.classList.add('hidden');
      if (pages._auth && authEl) {
        authEl.innerHTML = pages._auth.render();
        if (pages._auth.onMount) pages._auth.onMount(authEl);
      }
      return;
    }

    if (authEl) authEl.classList.add('hidden');
    if (shellEl) shellEl.classList.remove('hidden');

    const metaEl = document.getElementById('topbar-user-meta');
    if (metaEl) {
      metaEl.textContent = u.name + ' (' + u.uid + ') • ' + roleLabel(u.role);
    }

    if (!can(state.activeTab)) state.activeTab = 'profile';
    renderSidebar();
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
    state.auth = null;
    state.currentUser = null;
    state.restoringSession = false;
    state.modulesCache = {};
    state.activeTab = 'profile';
    inFlightModules = {};
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    if (!silent) toast('تم تسجيل الخروج بنجاح.', 'info');
    renderShell();
  }

  async function installPWA() {
    if (!deferredPrompt) {
      openIosInstallGuide();
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      document.getElementById('btn-pwa-install')?.classList.add('hidden');
    }
    deferredPrompt = null;
  }

  function openIosInstallGuide() {
    openModal(`
      <h3 class="card-title" style="margin-bottom:10px;">📲 تثبيت PARAMIND OS كتطبيق مستقل على هاتفك</h3>
      <div class="card" style="background:rgba(11,4,22,0.7);margin-bottom:12px;">
        <strong style="color:#6ee7b7;">على هواتف أندرويد وكمبيوتر Chrome/Edge:</strong>
        <p class="muted">افتح قائمة المتصفح (⋮) واختر <b>تثبيت التطبيق (Install App)</b> أو اضغط زر التثبيت الأخضر بالأعلى إن ظهر.</p>
        <strong style="color:#f6d876;">على هواتف آيفون (Safari):</strong>
        <ol class="muted" style="padding-right:18px;line-height:1.8;margin-bottom:0;">
          <li>افتح الرابط داخل متصفح <b>Safari</b>.</li>
          <li>اضغط على أيقونة المشاركة <b>(Share ⬆️)</b> في أسفل الشاشة.</li>
          <li>اختر <b>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</b> ثم <b>إضافة (Add)</b>.</li>
        </ol>
      </div>
      <div style="text-align:left;"><button class="btn btn-gold" onclick="PM.closeModal()">حسناً</button></div>
    `);
  }

  window.addEventListener('DOMContentLoaded', async () => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(reg => reg.update()).catch(() => {});
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      document.getElementById('btn-pwa-install')?.classList.remove('hidden');
    });

    try {
      const saved = localStorage.getItem(SESSION_KEY);
      if (saved) {
        const parsedAuth = JSON.parse(saved);
        if (parsedAuth && (parsedAuth.uid || parsedAuth.email) && parsedAuth.pin) {
          state.restoringSession = true;
          renderShell();
          try {
            const res = await api('login', {}, parsedAuth);
            state.restoringSession = false;
            applyBootstrap(res, parsedAuth);
            renderShell();
            return;
          } catch (e) {
            state.restoringSession = false;
            state.auth = null;
            if (e.isAuthError) {
              try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
            }
            toast('تعذر استعادة الجلسة السابقة: ' + e.message, 'warn');
          }
        }
      }
    } catch (e) {
      state.restoringSession = false;
    }
    renderShell();
  });

  return {
    state, pages, registerPage, esc, toast, openModal, closeModal,
    api, verifyCertPublic, applyBootstrap, syncNow, loadModule,
    roleLabel, can, getUser, getUserName, getSignatureUrl, getChiefMeInfo,
    buildSignatureFooterHtml, openPrintableReport, closePrintableReport,
    downloadPrintableHtml, openPrintablePopup, exportExcelSheets,
    navigate, renderShell, toggleSidebar, logout, installPWA, openIosInstallGuide
  };
})();