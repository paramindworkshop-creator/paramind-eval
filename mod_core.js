// ============================================================================
// PARAMIND OS v4.2 — mod_core.js
// المهمة: النواة، API Client، الصلاحيات، الراوتر، PWA، وقوالب PDF الرسمية
// ============================================================================

window.PM = (function () {
  const SESSION_KEY = 'paramind_os_v4_session';
  let deferredPrompt = null;

  const state = {
    auth: null,            // { uid, email, pin }
    currentUser: null,
    users: [],
    settings: {},
    evalQuestions: [],
    workshops: [],
    workshopEvals: [],
    memberEvals: { evaluatorsPath: [], leadersPath: [] },
    leaderEvals: [],
    pointsLog: [],
    signatures: {},
    modulesCache: {},      // CERTIFICATES, MAIL_LOGS, DRIVE_ASSETS, FEEDBACK_COMPLAINTS, EXECUTIVE_REPORTS, OFFBOARDING, Q_TASKS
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
    setTimeout(() => { if (div.parentElement) div.remove(); }, 4500);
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
      const json = await res.json();
      if (badge) { badge.className = 'badge b-ok'; badge.textContent = '● متصل بالسحابة'; }

      if (!json.ok && !json.success) {
        if (json.code === 'UNAUTHORIZED' || json.code === 'ACCOUNT_DISABLED') {
          if (state.currentUser) {
            toast('انتهت صلاحية الجلسة أو تم تجميد الحساب.', 'err');
            logout(true);
          }
        }
        throw new Error(json.error || 'فشل تنفيذ العملية على الخادم.');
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
    return await res.json();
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
    state.modulesCache = {}; // مسح الكاش الكسول ليتحدث عند فتح أي وحدة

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
    const res = await api('getModuleData', { module: key });
    state.modulesCache[key] = res.data || [];
    return state.modulesCache[key];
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

  // قوالب التواقيع التلقائية لكل وثيقة رسمية
  function buildSignatureFooterHtml(mode, trainerUid, trainerName) {
    const alaaSig = getSignatureUrl('AP-001');
    const aseelSig = getSignatureUrl('AP-002');
    const chief = getChiefMeInfo();
    const tUid = String(trainerUid || '').trim().toUpperCase();
    const tSig = tUid ? getSignatureUrl(tUid) : '';

    const box = (name, roleTxt, sigData) => `
      <div style="text-align:center;flex:1;min-width:160px;padding:8px;">
        <div style="height:64px;display:flex;align-items:center;justify-content:center;margin-bottom:6px;">
          ${sigData ? `<img src="${sigData}" style="max-height:60px;max-width:155px;object-fit:contain;" />` : `<span style="color:#94a3b8;font-size:11px;">(توقيع إلكتروني معتمد)</span>`}
        </div>
        <div style="border-top:1.5px solid #2a174a;padding-top:5px;font-weight:800;font-size:12.5px;color:#1a0d30;">${esc(name)}</div>
        <div style="font-size:11px;color:#64748b;">${esc(roleTxt)}</div>
      </div>`;

    if (mode === 'TRI_ME') {
      return `<div style="display:flex;gap:18px;justify-content:space-between;margin-top:26px;padding-top:14px;border-top:2px solid #d4af37;page-break-inside:avoid;">
        ${box('علاء عمر أحمد مرزوق', 'مؤسس ومسؤول المبادرة', alaaSig)}
        ${box(chief.name, chief.title, chief.sigUrl)}
        ${box('أسيل بهاء الدين ربيع', 'مؤسسة ومسؤولة المبادرة', aseelSig)}
      </div>`;
    }
    if (mode === 'CERT') {
      return `<div style="display:flex;gap:18px;justify-content:space-around;margin-top:26px;padding-top:14px;border-top:2px solid #d4af37;page-break-inside:avoid;">
        ${box('علاء عمر أحمد مرزوق', 'مؤسس المبادرة', alaaSig)}
        ${tSig ? box(trainerName || getUserName(tUid), 'المدرب المعتمد للورشة', tSig) : ''}
        ${box('أسيل بهاء الدين ربيع', 'مؤسسة المبادرة', aseelSig)}
      </div>`;
    }
    // FOUNDERS_ONLY (تقرير الحضور والتقرير التنفيذي بالذكاء الاصطناعي)
    return `<div style="display:flex;gap:28px;justify-content:space-around;margin-top:26px;padding-top:14px;border-top:2px solid #d4af37;page-break-inside:avoid;">
      ${box('علاء عمر أحمد مرزوق', 'مؤسس ومسؤول المبادرة', alaaSig)}
      ${box('أسيل بهاء الدين ربيع', 'مؤسسة ومسؤولة المبادرة', aseelSig)}
    </div>`;
  }

  function openPrintableReport(opts) {
    const win = window.open('', '_blank');
    if (!win) {
      toast('يرجى السماح بفتح النوافذ المنبثقة (Pop-ups) لطباعة التقرير PDF.', 'warn');
      return;
    }
    const metaRows = (opts.metaPairs || []).map(p =>
      `<div><span style="color:#64748b;font-size:11px;display:block;">${esc(p[0])}</span><strong style="color:#1a0d30;font-size:13px;">${esc(p[1])}</strong></div>`
    ).join('');

    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"/>
      <title>${esc(opts.title || 'تقرير PARAMIND الرسمي')}</title>
      <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap" rel="stylesheet"/>
      <style>
        @page { size: A4; margin: 12mm; }
        * { box-sizing:border-box; font-family:'Cairo', Tahoma, Arial, sans-serif; }
        body { margin:0; padding:18px; background:#f8fafc; color:#0f172a; }
        .doc-sheet { max-width:920px; margin:0 auto; background:#ffffff; border:1px solid #cbd5e1; border-radius:14px; padding:24px 28px; box-shadow:0 8px 30px rgba(0,0,0,0.08); }
        .doc-head { display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #d4af37; padding-bottom:12px; margin-bottom:16px; }
        .meta-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; background:#f8f5ff; border:1px solid #ddd6fe; border-radius:10px; padding:12px; margin-bottom:18px; }
        table { width:100%; border-collapse:collapse; margin:12px 0; font-size:12px; }
        th { background:#1a0d30; color:#f6d876; padding:8px; text-align:right; border:1px solid #311b58; }
        td { padding:7px 8px; border:1px solid #e2e8f0; vertical-align:top; }
        tr:nth-child(even) td { background:#fafafa; }
        .sec-h { color:#1a0d30; border-right:4px solid #d4af37; padding-right:10px; margin:18px 0 8px; font-size:15px; font-weight:800; }
        .print-bar { max-width:920px; margin:0 auto 12px; display:flex; justify-content:space-between; align-items:center; }
        .p-btn { background:#1a0d30; color:#f6d876; border:none; padding:9px 20px; border-radius:10px; font-weight:800; cursor:pointer; }
        @media print { .print-bar { display:none !important; } body { background:#fff; padding:0; } .doc-sheet { border:none; box-shadow:none; padding:0; } }
      </style></head><body>
      <div class="print-bar">
        <span style="font-size:12.5px;color:#475569;">اختر <b>Save as PDF</b> لحفظ الوثيقة بجودة عالية أو اطبعها مباشرة.</span>
        <button class="p-btn" onclick="window.print()">🖨️ طباعة / حفظ PDF</button>
      </div>
      <div class="doc-sheet">
        <div class="doc-head">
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
        ${metaRows ? `<div class="meta-grid">${metaRows}</div>` : ''}
        ${opts.bodyHtml || ''}
        ${buildSignatureFooterHtml(opts.signatureMode || 'FOUNDERS_ONLY', opts.trainerUid, opts.trainerName)}
      </div></body></html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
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
      box.innerHTML = `<div class="card"><h3 class="card-title">⏳ هذه الصفحة (${esc(tabId)}) قيد الإضافة</h3><p class="muted">سيتم تفعيلها بمجرد إضافة ملفها الخاص في الخطوات القادمة.</p></div>`;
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
    state.modulesCache = {};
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

  // تهيئة PWA واسترجاع الجلسة عند التحميل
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
          renderShell();
          try {
            const res = await api('login', {}, parsedAuth);
            applyBootstrap(res, parsedAuth);
            renderShell();
            return;
          } catch (e) {
            state.auth = null;
          }
        }
      }
    } catch (e) {}
    renderShell();
  });

  return {
    state, pages, registerPage, esc, toast, openModal, closeModal,
    api, verifyCertPublic, applyBootstrap, syncNow, loadModule,
    roleLabel, can, getUser, getUserName, getSignatureUrl, getChiefMeInfo,
    buildSignatureFooterHtml, openPrintableReport, exportExcelSheets,
    navigate, renderShell, toggleSidebar, logout, installPWA, openIosInstallGuide
  };
})();