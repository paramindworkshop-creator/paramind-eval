// ============================================================================
// PARAMIND OS v5.1.0 — mod_auth_profile.js
// الدخول، DEMO، التحقق العام، لوحتي وملفي، الأوسمة الـ 5، قصتي، وملف الإنجاز PDF
// ============================================================================

(function () {
  const {
    esc, isSafeHttpUrl, toast, api, state, flags, isDemo,
    applyBootstrap, saveTokenStorage, getSignatureUrl, resizeImageDataUrl, openPrintableReport
  } = window.PM;

  let authTab = 'login'; // 'login' | 'verify'
  let dashData = null;
  let myBadges = [];
  let sigCtx = null;
  let sigDrawing = false;
  let sigDirty = false;
  let pinModalShownOnce = false;

  // ---------------- 1. شاشة الدخول، DEMO، والتحقق العام من الشهادات ----------------
  PM.registerPage('_auth', {
    title: 'تسجيل الدخول',
    icon: '🔐',
    render() {
      if (state.restoringSession) {
        return `
          <div class="auth-card" style="text-align:center;padding:44px 24px;">
            <img src="icon-512.png" alt="PARAMIND" class="brand-logo-lg" onerror="this.style.display='none'" />
            <h2 class="gold-text" style="margin:14px 0 6px;">PARAMIND OS v5.1</h2>
            <div style="margin:20px 0;"><span class="spinner"></span></div>
            <div style="font-weight:800;color:var(--gold-light);">⏳ جارٍ استعادة جلستك والمزامنة مع السحابة...</div>
          </div>`;
      }

      return `
        <div class="auth-card">
          <div class="brand-center">
            <img src="icon-512.png" alt="PARAMIND" class="brand-logo-lg" onerror="this.style.display='none'" />
            <h1 class="gold-text" style="margin:12px 0 4px;font-size:24px;font-weight:900;">PARAMIND OS</h1>
            <div class="muted">منظومة الإدارة والجودة والتدريب — معرفة بلا حدود.. إنسان بلا قيود</div>
          </div>

          <div class="tabs-bar" style="justify-content:center;">
            <button type="button" class="tab-btn ${authTab === 'login' ? 'active' : ''}" onclick="PM.pages._auth.switchTab('login')">🔐 دخول الكوادر</button>
            <button type="button" class="tab-btn ${authTab === 'verify' ? 'active' : ''}" onclick="PM.pages._auth.switchTab('verify')">🏅 التحقق من الشهادات</button>
          </div>

          ${authTab === 'login' ? `
            <form onsubmit="PM.pages._auth.handleLogin(event)">
              <div class="field">
                <label>الرقم الوظيفي (مثل AP-001) أو البريد الإلكتروني</label>
                <input type="text" id="login-ident" required dir="ltr" placeholder="AP-001 أو example@gmail.com" autocomplete="username" autocapitalize="none" />
              </div>
              <div class="field">
                <label>رمز الدخول / كلمة المرور</label>
                <div style="display:flex;gap:8px;">
                  <input type="password" id="login-secret" required dir="ltr" placeholder="••••" autocomplete="current-password" />
                  <button type="button" class="btn btn-outline btn-sm" aria-label="إظهار كلمة المرور" onclick="const el=document.getElementById('login-secret');el.type=el.type==='password'?'text':'password';">👁️</button>
                </div>
              </div>
              <label style="display:flex;align-items:center;gap:8px;margin-bottom:14px;font-size:13px;cursor:pointer;">
                <input type="checkbox" id="login-remember" checked />
                <span>تذكر جلستي على هذا الجهاز (12 ساعة)</span>
              </label>
              <div id="login-err-box" class="badge b-err hidden" style="width:100%;justify-content:center;padding:9px;margin-bottom:12px;border-radius:10px;white-space:normal;text-align:center;"></div>
              <button type="submit" id="btn-login-go" class="btn btn-gold" style="width:100%;padding:12px;font-size:15px;">تسجيل الدخول إلى المنظومة</button>
            </form>
            <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border-soft);text-align:center;">
              <button type="button" id="btn-demo-go" class="btn btn-outline btn-sm" style="width:100%;" onclick="PM.pages._auth.loginDemo()">
                👁️ استكشاف النظام بوضع DEMO التجريبي (للقراءة فقط)
              </button>
            </div>
          ` : `
            <form onsubmit="PM.pages._auth.handleVerify(event)">
              <div class="field">
                <label>الرقم التسلسلي للشهادة (مثال: PRM-2026-10001 أو WS-...)</label>
                <input type="text" id="verify-serial-inp" required dir="ltr" placeholder="PRM-2026-10001" autocapitalize="characters" />
              </div>
              <button type="submit" class="btn btn-gold" style="width:100%;padding:12px;">🔍 فحص والتحقق الفوري</button>
            </form>
            <div id="verify-result-box" style="margin-top:14px;"></div>
          `}
        </div>`;
    },
    onMount() {
      if (state.restoringSession) return;
      const p = new URLSearchParams(window.location.search).get('verify');
      if (p && authTab !== 'verify') {
        authTab = 'verify';
        PM.renderShell();
        setTimeout(() => {
          const inp = document.getElementById('verify-serial-inp');
          if (inp) {
            inp.value = p;
            this.runVerify(p);
          }
        }, 60);
      }
    },
    switchTab(t) {
      authTab = t;
      PM.renderShell();
    },
    async doAuthLogin(identifier, secret, rememberMe) {
      const errBox = document.getElementById('login-err-box');
      if (errBox) errBox.classList.add('hidden');
      const res = await api('login', { identifier, secret });
      saveTokenStorage(res.sessionToken, rememberMe);
      const boot = await api('bootstrap', {});
      applyBootstrap(boot);
      dashData = null;
      myBadges = [];
      pinModalShownOnce = false;
      if (!boot.user.mustChangePin) {
        await autoSyncSeedSignatures();
      }
      toast('مرحباً بك، ' + boot.user.fullName + ' ✨', 'ok');
      PM.renderShell();
    },
    async handleLogin(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-login-go');
      const errBox = document.getElementById('login-err-box');
      btn.disabled = true;
      btn.textContent = '⏳ جارٍ التحقق...';
      try {
        await this.doAuthLogin(
          document.getElementById('login-ident').value.trim(),
          document.getElementById('login-secret').value.trim(),
          Boolean(document.getElementById('login-remember')?.checked)
        );
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        }
        btn.disabled = false;
        btn.textContent = 'تسجيل الدخول إلى المنظومة';
      }
    },
    async loginDemo() {
      const btn = document.getElementById('btn-demo-go');
      const errBox = document.getElementById('login-err-box');
      btn.disabled = true;
      btn.textContent = '⏳ جارٍ فتح الاستكشاف التجريبي...';
      try {
        await this.doAuthLogin('DEMO', 'DEMO', false);
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        }
        btn.disabled = false;
        btn.textContent = '👁️ استكشاف النظام بوضع DEMO التجريبي (للقراءة فقط)';
      }
    },
    async handleVerify(e) {
      e.preventDefault();
      await this.runVerify(document.getElementById('verify-serial-inp').value.trim());
    },
    async runVerify(serial) {
      const box = document.getElementById('verify-result-box');
      if (!box) return;
      box.innerHTML = '<div style="text-align:center;padding:14px;"><span class="spinner"></span></div>';
      try {
        const res = await PM.verifyCertPublic(serial);
        if (res.valid) {
          const sn = res.serialNumber || res.certSerial || serial;
          box.innerHTML = `
            <div class="card" style="border-color:var(--ok);background:rgba(16,185,129,0.12);margin:0;">
              <div style="font-weight:900;color:#6ee7b7;margin-bottom:8px;">✅ ${esc(res.message || 'الشهادة صالحة ومعتمدة')}</div>
              <div style="font-size:13px;line-height:1.9;">
                <div><b>نوع الشهادة:</b> ${esc(res.certTitleAr)}</div>
                <div><b>الاسم:</b> ${esc(res.recipientName)}</div>
                ${res.department ? `<div><b>القسم:</b> ${esc(res.department)}</div>` : ''}
                ${res.wsTitle ? `<div><b>الورشة:</b> ${esc(res.wsTitle)}</div>` : ''}
                ${res.hoursCount ? `<div><b>الساعات المعتمدة:</b> ${esc(res.hoursCount)}</div>` : ''}
                <div><b>تاريخ الإصدار:</b> ${esc(res.issueDate)}</div>
                <div><b>الرقم التسلسلي:</b> <span class="mono">${esc(sn)}</span></div>
              </div>
              ${isSafeHttpUrl(res.driveUrl) ? `<div style="margin-top:10px;"><a href="${esc(res.driveUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-emerald btn-sm">📄 فتح الشهادة PDF</a></div>` : ''}
            </div>`;
        } else {
          box.innerHTML = `
            <div class="card" style="border-color:var(--err);background:rgba(239,68,68,0.12);margin:0;">
              <b style="color:#fca5a5;">❌ ${esc(res.message || 'الشهادة غير صالحة أو ملغاة.')}</b>
              ${res.revokedAt ? `<div class="muted" style="margin-top:4px;">تاريخ الإلغاء: ${esc(res.revokedAt)}</div>` : ''}
            </div>`;
        }
      } catch (err) {
        box.innerHTML = `<div class="badge b-err" style="width:100%;padding:10px;white-space:normal;">${esc(err.message)}</div>`;
      }
    }
  });

  async function autoSyncSeedSignatures() {
    if (!flags().isFounder || (state.currentUser && state.currentUser.mustChangePin)) return;
    const fb = window.PARAMIND_SIGNATURES || {};
    const seeds = [
      { uid: 'AP-001', roleLabel: 'مؤسس ومسؤول المبادرة', dataUrl: fb.alaa },
      { uid: 'AP-002', roleLabel: 'مؤسسة ومسؤولة المبادرة', dataUrl: fb.aseel },
      { uid: 'AP-006', roleLabel: 'مسؤول قسم التقييم والمتابعة', dataUrl: fb.marwa }
    ];
    for (const s of seeds) {
      if (s.dataUrl && (!state.signatures[s.uid] || !state.signatures[s.uid].dataUrl)) {
        try {
          const r = await api('saveUserSignature', { targetUid: s.uid, roleLabel: s.roleLabel, signatureBase64: s.dataUrl });
          if (r.signature) state.signatures[s.uid] = { uid: s.uid, dataUrl: s.dataUrl, isApproved: true };
        } catch (e) {}
      }
    }
  }

  // ---------------- 2. صفحة لوحتي وملفي الشخصي ----------------
  PM.registerPage('profile', {
    title: 'لوحتي وملفي الشخصي',
    icon: '🪪',
    render() {
      const u = state.currentUser;
      const f = flags();
      const d = dashData;
      const ob = u.onboarding || {};
      const mySig = getSignatureUrl(u.uid);

      const stBadge = u.status === 'ACTIVE'
        ? '<span class="badge b-ok">نشط</span>'
        : (u.status === 'ON_LEAVE'
            ? `<span class="badge b-warn">إجازة مؤقتة${u.leaveUntil ? ' حتى ' + esc(u.leaveUntil) : ''}</span>`
            : `<span class="badge b-err">${esc(u.status)}</span>`);

      const msgs = (d && d.adminMessages) || state.adminMessages || [];
      const tasks = (d && d.myTasksTimeline) || [];
      const meetings = (d && d.upcomingMeetings) || [];
      const pf = (d && d.portfolioSummary) || {};

      const obSteps = [
        { k: 'codeOfConduct', lbl: 'ميثاق السلوك المهني (Code of Conduct)', locked: false },
        { k: 'eSignature', lbl: 'توثيق واعتماد التوقيع الإلكتروني', locked: true },
        { k: 'deptSopRead', lbl: 'قراءة دليل إجراءات القسم (SOP)', locked: false },
        { k: 'orientationSession', lbl: 'حضور اللقاء التعريفي للمبادرة', locked: !f.isFounder && !f.isLeader }
      ];
      const obDoneCount = obSteps.filter((s) => Boolean(ob[s.k])).length;

      return `
        ${u.mustChangePin && !isDemo() ? `
          <div class="card" style="border-color:var(--warn);background:rgba(245,158,11,0.14);">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
              <div><b style="color:#fcd34d;">🔑 إجراء أمني إلزامي:</b> ما زلت تستخدم رمز الدخول الأولي (PIN). يرجى تحديثه إلى كلمة مرور جديدة لتفعيل جميع شاشات المنظومة.</div>
              <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.profile.openCredsModal(true)">تغيير كلمة المرور الآن</button>
            </div>
          </div>
        ` : ''}

        ${u.formerExitBadge ? `
          <div class="card" style="border-color:var(--warn);background:rgba(245,158,11,0.1);">
            <strong style="color:#fcd34d;">📌 شارة السجل الدائمة:</strong> <span>${esc(u.formerExitBadge)}</span>
          </div>
        ` : ''}

        ${msgs.length ? `
          <div class="card" style="border-color:var(--gold);background:linear-gradient(135deg, rgba(212,175,55,0.14), rgba(24,11,46,0.92));">
            <div class="card-header">
              <h3 class="card-title">💌 رسائل خاصة من الإدارة العليا</h3>
              <span class="badge b-gold">${msgs.length}</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${msgs.slice(0, 5).map((m) => `
                <div style="background:rgba(9,3,20,0.75);border:1px solid ${m.isRead ? 'var(--border-soft)' : 'var(--gold)'};border-radius:12px;padding:12px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
                    <div><span class="badge b-gold">${esc(m.msgCategory)}</span> <b style="color:var(--gold-light);">${esc(m.title)}</b></div>
                    <span class="muted" style="font-size:11px;">بقلم: <b>${esc(m.senderName)}</b> • ${esc(String(m.createdAt || '').slice(0, 10))}</span>
                  </div>
                  <p style="margin:6px 0 0;font-size:13.5px;line-height:1.75;white-space:pre-line;">${esc(m.body)}</p>
                  ${!m.isRead && !isDemo() ? `<div style="margin-top:8px;"><button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.profile.markMsgRead('${esc(m.msgId)}')">✓ تم الاطلاع</button></div>` : ''}
                </div>`).join('')}
            </div>
          </div>
        ` : ''}

        <div class="grid-4" style="margin-bottom:16px;">
          <div class="kpi-box">
            <div><div class="kpi-lbl">رصيد النقاط</div><div class="kpi-num">${Number(u.points || 0)}</div></div>
            <span class="badge b-gold">نقطة</span>
          </div>
          <div class="kpi-box">
            <div>
              <div class="kpi-lbl">الإنذارات الحالية</div>
              <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:5px;">
                <span class="badge b-ok">🟢 ${u.greenWarnings || 0}/5</span>
                <span class="badge b-warn">🟡 ${u.yellowWarnings || 0}/3</span>
                <span class="badge b-err">🔴 ${u.redWarnings || 0}</span>
              </div>
            </div>
          </div>
          <div class="kpi-box">
            <div>
              <div class="kpi-lbl">الورش الفعلية / التجريبية</div>
              <div class="kpi-num" style="font-size:19px;">${Number(u.workshopsCount || 0)} <span class="muted" style="font-size:12px;">(${Number(u.totalHours || 0)}س)</span></div>
              <div class="muted" style="font-size:11px;">تجريبية: ${Number(u.trialWorkshopsCount || 0)} (${Number(u.trialHours || 0)}س)</div>
            </div>
          </div>
          <div class="kpi-box">
            <div>
              <div class="kpi-lbl">${f.isLeader ? 'متوسط التقييم القيادي' : 'ملف الإنجاز والشهادات'}</div>
              <div class="kpi-num" style="font-size:19px;">${f.isLeader ? Number(u.leaderScore || 0) + ' / 10' : Number(pf.certificatesCount || 0) + ' شهادة'}</div>
            </div>
            ${!isDemo() ? `
              <div style="display:flex;flex-direction:column;gap:4px;">
                <button type="button" class="btn btn-gold btn-sm" id="btn-srv-pdf" onclick="PM.pages.profile.downloadOfficialPortfolioPdf()">📄 PDF الرسمي</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.profile.printPortfolio()">🖨️ معاينة</button>
              </div>
            ` : ''}
          </div>
        </div>

        <div class="grid-2">
          <!-- البطاقة الشخصية والصلاحيات -->
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">🪪 البطاقة التعريفية الرسمية</h3>
              ${stBadge}
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;font-size:13px;">
              <div><span class="muted">الاسم:</span><br><b>${esc(u.fullName)}</b></div>
              <div><span class="muted">الرقم الوظيفي:</span><br><b class="mono gold-text">${esc(u.empCode)}</b></div>
              <div><span class="muted">القسم:</span><br><b>${esc(u.department)}</b></div>
              <div><span class="muted">المسمى:</span><br><b>${esc(u.subRole || state.permissions.roleTitleAr)}</b></div>
              <div><span class="muted">المحافظة / التخصص:</span><br><b>${esc(u.gov || '—')} • ${esc(u.spec || '—')}</b></div>
              <div><span class="muted">MBTI / الانضمام:</span><br><b>${esc(u.mbti || '—')} • ${esc(u.joinedAt || '—')}</b></div>
              <div style="grid-column:1 / -1;"><span class="muted">البريد:</span> <b dir="ltr">${esc(u.email || '—')}</b> | <span class="muted">الهاتف:</span> <b dir="ltr">${esc(u.phone || '—')}</b></div>
            </div>
            ${!isDemo() ? `
              <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border-soft);">
                <button type="button" class="btn ${u.status === 'ON_LEAVE' ? 'btn-emerald' : 'btn-outline'} btn-sm" onclick="PM.pages.profile.openLeaveModal()">
                  ${u.status === 'ON_LEAVE' ? '☀️ إنهاء الإجازة' : '🌙 طلب إجازة / تجميد مؤقت'}
                </button>
                <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.profile.openCredsModal(false)">🔑 بياناتي وكلمة المرور</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.profile.openStoryModal()">✍️ قصتي وبصمتي</button>
                ${f.isTrainer ? `<button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.profile.openTrainerBioModal()">🎓 ملف المدرب</button>` : ''}
              </div>
            ` : ''}

            <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-soft);">
              <strong style="color:var(--gold-light);font-size:12.5px;">🛡️ الصلاحيات المتاحة لك:</strong>
              <ul style="margin:6px 0 0;padding-right:18px;font-size:12.5px;line-height:1.75;color:var(--text-muted);">
                ${(state.permissions.capabilitiesAr || []).map((c) => `<li>${esc(c)}</li>`).join('')}
              </ul>
            </div>
          </div>

          <!-- قائمة التهيئة + الاجتماعات القادمة -->
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">✅ قائمة التهيئة (${obDoneCount}/4)</h3>
              <span class="badge ${obDoneCount === 4 ? 'b-ok' : 'b-warn'}">${Math.round((obDoneCount / 4) * 100)}%</span>
            </div>
            <div class="progress-bar" style="margin-bottom:12px;"><div class="progress-fill" style="width:${Math.round((obDoneCount / 4) * 100)}%;"></div></div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">
              ${obSteps.map((s) => `
                <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:10px;background:rgba(11,4,22,0.55);border:1px solid ${ob[s.k] ? 'rgba(16,185,129,0.45)' : 'var(--border-soft)'};cursor:${s.locked || isDemo() ? 'default' : 'pointer'};">
                  <span style="font-size:12.5px;font-weight:700;">${ob[s.k] ? '✅' : '⏳'} ${esc(s.lbl)}</span>
                  <input type="checkbox" ${ob[s.k] ? 'checked' : ''} ${s.locked || isDemo() ? 'disabled' : ''} onchange="PM.pages.profile.toggleOnboarding('${s.k}', this.checked)" />
                </label>`).join('')}
            </div>

            <div class="card-header" style="margin-top:8px;">
              <h3 class="card-title">📅 مواعيد الاجتماعات التالية</h3>
              <button type="button" class="btn btn-outline btn-sm" onclick="PM.navigate('tasks_meetings')">التفاصيل والحضور</button>
            </div>
            ${!d ? '<div style="text-align:center;padding:12px;"><span class="spinner"></span></div>' : (
              meetings.length ? meetings.slice(0, 5).map((m) => `
                <div style="padding:9px 11px;border-radius:10px;background:rgba(11,4,22,0.55);border:1px solid var(--border-soft);margin-bottom:7px;font-size:12.5px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                    <b>${esc(m.title)}</b>
                    <span class="badge ${m.isMandatory ? 'b-err' : 'b-ok'}">${m.isMandatory ? 'إجباري' : 'اختياري'}</span>
                  </div>
                  <div class="muted" style="margin-top:3px;">📆 ${esc(m.meetingDate)} ⏰ ${esc(m.meetingTime)} • المنشئ: <b>${esc(m.creatorName)}</b> (${esc(m.creatorTypeAr)})</div>
                </div>`).join('') : '<p class="muted">لا توجد اجتماعات قادمة مجدولة حالياً.</p>'
            )}
          </div>
        </div>

        <!-- الأوسمة الخمسة (Badges) -->
        ${!isDemo() ? `
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">🏅 أوسمة التميز الخمسة</h3>
              <span class="badge b-gold">مكتسب: ${myBadges.filter((b) => b.earned).length} / 5</span>
            </div>
            <div class="grid-3">
              ${myBadges.length ? myBadges.map((b) => `
                <div style="padding:12px;border-radius:12px;background:${b.earned ? 'rgba(212,175,55,0.12)' : 'rgba(11,4,22,0.5)'};border:1px solid ${b.earned ? 'var(--gold)' : 'var(--border-soft)'};opacity:${b.earned ? '1' : '0.62'};">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                    <b style="font-size:14px;color:${b.earned ? 'var(--gold-light)' : '#e2e8f0'};">${esc(b.icon)} ${esc(b.titleAr)}</b>
                    <span class="badge ${b.earned ? 'b-ok' : 'b-info'}">${b.earned ? '✓ مكتسب' : 'قيد السعي'}</span>
                  </div>
                  <div class="muted" style="font-size:11.5px;">${esc(b.descAr)}</div>
                </div>`).join('') : '<div class="muted">جارٍ حساب الأوسمة...</div>'}
            </div>
          </div>
        ` : ''}

        <!-- الخط الزمني للمهام -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📋 لوحة المهام الحالية المترتبة عليك</h3>
            <button type="button" class="btn btn-outline btn-sm" onclick="PM.navigate('tasks_meetings')">➕ مهامي / الجدول الكامل</button>
          </div>
          ${!d ? '<div style="text-align:center;padding:14px;"><span class="spinner"></span></div>' : (
            tasks.length ? `
              <div class="table-wrap"><table><thead><tr><th>المهمة</th><th>المصدر</th><th>المسؤول المكلّف</th><th>الموعد</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>
                ${tasks.map((t) => `
                  <tr>
                    <td><b>${esc(t.taskType)}</b>${t.notes ? `<div class="muted" style="font-size:11px;">${esc(t.notes)}</div>` : ''}</td>
                    <td><span class="badge b-info">${esc(t.wsTitle || t.sopRef || t.taskOrigin)}</span></td>
                    <td>${esc(t.creatorName)}</td>
                    <td dir="ltr">${esc(t.dueDate)} ${esc(t.dueTime)}</td>
                    <td><span class="badge ${t.status === 'COMPLETED' ? 'b-ok' : (t.status === 'CANCELLED' ? 'b-err' : 'b-warn')}">${esc(t.status)}</span></td>
                    <td>
                      ${!isDemo() && t.status !== 'COMPLETED' && t.status !== 'CANCELLED' ? `<button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.profile.completeTask('${esc(t.taskId)}')">✓ إنجاز</button>` : '—'}
                    </td>
                  </tr>`).join('')}
              </tbody></table></div>
            ` : '<p class="muted">لا توجد مهام موكلة إليك حالياً ✨</p>'
          )}
        </div>

        <!-- التوقيع الإلكتروني + السجل التاريخي -->
        ${!isDemo() ? `
          <div class="grid-2">
            <div class="card">
              <div class="card-header">
                <h3 class="card-title">✒️ توقيعي الإلكتروني الرسمي</h3>
                ${d ? `<span class="badge ${d.signatureApproved ? 'b-ok' : (d.hasSignature ? 'b-warn' : 'b-info')}">${d.signatureApproved ? 'معتمد للشهادات' : (d.hasSignature ? 'بانتظار الاعتماد' : 'غير مرفوع')}</span>` : ''}
              </div>
              <div class="sig-pad-wrap"><canvas id="profile-sig-canvas" class="sig-canvas" width="360" height="135"></canvas></div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">
                <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.profile.saveSig()">💾 حفظ التوقيع</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.profile.clearSig()">🧹 مسح</button>
                <label class="btn btn-outline btn-sm" style="margin:0;cursor:pointer;">📤 رفع صورة
                  <input type="file" accept="image/*" class="hidden" onchange="PM.pages.profile.uploadSig(event)" />
                </label>
              </div>
              ${mySig ? `<div style="margin-top:10px;"><span class="muted">المحفوظ حالياً:</span><br><img src="${mySig}" style="max-height:68px;background:#fff;padding:5px 12px;border-radius:8px;margin-top:4px;" /></div>` : ''}
            </div>

            <div class="card">
              <div class="card-header">
                <h3 class="card-title">📜 السجل التاريخي في المبادرة</h3>
                <span class="badge b-gold">${(u.history || []).length}</span>
              </div>
              ${(u.history && u.history.length)
                ? `<ul style="margin:0;padding-right:18px;max-height:240px;overflow-y:auto;line-height:1.85;font-size:12.5px;">${u.history.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>`
                : '<p class="muted">لا توجد حركات تاريخية مسجلة.</p>'}
            </div>
          </div>
        ` : ''}
      `;
    },
    async onMount() {
      this.mountCanvas();
      if (state.currentUser && state.currentUser.mustChangePin && !isDemo() && !pinModalShownOnce) {
        pinModalShownOnce = true;
        setTimeout(() => this.openCredsModal(true), 120);
      }

      if (!dashData || (!isDemo() && !myBadges.length)) {
        try {
          const calls = [api('getMyDashboard', {})];
          if (!isDemo() && !(state.currentUser && state.currentUser.mustChangePin)) {
            calls.push(api('getMyBadges', {}));
          }
          const results = await Promise.allSettled(calls);
          if (results[0].status === 'fulfilled' && results[0].value) {
            dashData = results[0].value;
            if (dashData.user) state.currentUser = dashData.user;
          }
          if (results[1] && results[1].status === 'fulfilled' && results[1].value) {
            myBadges = results[1].value.badges || [];
          }
          if (state.activeTab === 'profile') {
            const box = document.getElementById('page-container');
            if (box) {
              box.innerHTML = this.render();
              this.mountCanvas();
            }
          }
        } catch (e) {}
      }
    },
    mountCanvas() {
      const c = document.getElementById('profile-sig-canvas');
      if (!c) return;
      sigCtx = c.getContext('2d');
      sigCtx.lineWidth = 2.6;
      sigCtx.lineCap = 'round';
      sigCtx.lineJoin = 'round';
      sigCtx.strokeStyle = '#111827';
      sigDirty = false;
      const pos = (e) => {
        const r = c.getBoundingClientRect();
        return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
      };
      c.onpointerdown = (e) => {
        e.preventDefault();
        c.setPointerCapture(e.pointerId);
        sigDrawing = true;
        sigDirty = true;
        const p = pos(e);
        sigCtx.beginPath();
        sigCtx.moveTo(p.x, p.y);
      };
      c.onpointermove = (e) => {
        if (!sigDrawing) return;
        const p = pos(e);
        sigCtx.lineTo(p.x, p.y);
        sigCtx.stroke();
      };
      c.onpointerup = () => { sigDrawing = false; };
      c.onpointercancel = () => { sigDrawing = false; };
    },
    clearSig() {
      const c = document.getElementById('profile-sig-canvas');
      if (c && sigCtx) {
        sigCtx.clearRect(0, 0, c.width, c.height);
        sigDirty = false;
      }
    },
    uploadSig(evt) {
      const file = evt.target.files[0];
      if (!file) return;
      const r = new FileReader();
      r.onload = (ev) => resizeImageDataUrl(ev.target.result, 360, 135, (resized) => {
        const img = new Image();
        img.onload = () => {
          const c = document.getElementById('profile-sig-canvas');
          if (!c || !sigCtx) return;
          sigCtx.clearRect(0, 0, c.width, c.height);
          sigCtx.drawImage(img, (c.width - img.width) / 2, (c.height - img.height) / 2);
          sigDirty = true;
        };
        img.src = resized;
      });
      r.readAsDataURL(file);
    },
    async saveSig() {
      const c = document.getElementById('profile-sig-canvas');
      if (!c || !sigDirty) {
        toast('ارسم توقيعك أو ارفع صورة أولاً.', 'warn');
        return;
      }
      try {
        const res = await api('saveUserSignature', { signatureBase64: c.toDataURL('image/png') });
        if (res.signature) {
          state.signatures[state.currentUser.uid] = {
            uid: state.currentUser.uid,
            dataUrl: res.signature.signatureBase64,
            isApproved: res.signature.isApproved
          };
        }
        dashData = null;
        toast('تم حفظ توقيعك الإلكتروني ✅', 'ok');
        PM.navigate('profile');
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    async toggleOnboarding(stepKey, isDone) {
      try {
        const res = await api('updateOnboarding', { stepKey, isDone });
        if (res.user) state.currentUser = res.user;
        toast('تم تحديث قائمة التهيئة ✅', 'ok');
        PM.navigate('profile');
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    async completeTask(taskId) {
      try {
        await api('updateAssignedTask', { taskId, status: 'COMPLETED' });
        dashData = null;
        toast('تم اعتماد إنجاز المهمة ✅', 'ok');
        PM.navigate('profile');
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    async markMsgRead(msgId) {
      try {
        await api('markAdminMessageRead', { msgId });
        if (dashData && dashData.adminMessages) {
          const m = dashData.adminMessages.find((x) => x.msgId === msgId);
          if (m) m.isRead = true;
        }
        PM.navigate('profile');
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    openLeaveModal() {
      const u = state.currentUser;
      const isOnLeave = u.status === 'ON_LEAVE';
      PM.openModal(`
        <h3 class="card-title">${isOnLeave ? '☀️ إنهاء الإجازة والعودة للنشاط' : '🌙 طلب إجازة / تجميد مؤقت (امتحانات / ظروف)'}</h3>
        <p class="muted">أثناء الإجازة المؤقتة، يتم استثناؤك تلقائياً من تكليف المهام وعقوبات الاجتماعات الإجبارية.</p>
        <form onsubmit="PM.pages.profile.submitLeave(event)">
          ${!isOnLeave ? `
            <div class="field"><label>تاريخ انتهاء الإجازة (اختياري — تفك تلقائياً بعده)</label><input type="date" id="lv-until" min="${esc(state.serverDate)}" /></div>
            <div class="field"><label>السبب *</label><input type="text" id="lv-reason" required placeholder="مثال: فترة امتحانات نهائية" /></div>
          ` : ''}
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" class="btn ${isOnLeave ? 'btn-emerald' : 'btn-gold'}">${isOnLeave ? 'تأكيد العودة للنشاط' : 'تفعيل الإجازة المؤقتة'}</button>
          </div>
        </form>
      `);
    },
    async submitLeave(e) {
      e.preventDefault();
      const enable = state.currentUser.status !== 'ON_LEAVE';
      try {
        const res = await api('toggleLeaveFreeze', {
          enable,
          leaveUntil: document.getElementById('lv-until')?.value || '',
          reason: document.getElementById('lv-reason')?.value.trim() || ''
        });
        if (res.user) state.currentUser = res.user;
        PM.closeModal();
        toast(enable ? 'تم تفعيل الإجازة المؤقتة بنجاح.' : 'أهلاً بعودتك! تم تفعيل حسابك.', 'ok');
        PM.navigate('profile');
      } catch (err) {
        toast(err.message, 'err');
      }
    },
    openCredsModal(forced) {
      const u = state.currentUser;
      const isForced = Boolean(forced || u.mustChangePin);
      PM.openModal(`
        <h3 class="card-title">${isForced ? '🔐 تعيين كلمة مرور جديدة (إلزامي لحماية حسابك)' : '🔑 تعديل بياناتي وتغيير كلمة المرور'}</h3>
        <form onsubmit="PM.pages.profile.submitCreds(event, ${isForced})">
          <div class="grid-2">
            <div class="field"><label>رقم الهاتف</label><input type="text" id="cr-phone" dir="ltr" value="${esc(u.phone || '')}" /></div>
            <div class="field"><label>المحافظة</label><input type="text" id="cr-gov" value="${esc(u.gov || '')}" /></div>
            <div class="field"><label>التخصص</label><input type="text" id="cr-spec" value="${esc(u.spec || '')}" /></div>
            <div class="field"><label>نمط الشخصية MBTI</label><input type="text" id="cr-mbti" value="${esc(u.mbti || '')}" /></div>
          </div>
          <hr style="border-color:var(--border-soft);margin:10px 0;">
          <div class="muted" style="margin-bottom:8px;">كلمة المرور المعتمدة: من <b>6 إلى 32 خانة</b> تحتوي على <b>أرقام وأحرف معاً</b> (مثال: <span class="mono">1234ab</span> أو <span class="mono">Paramind2026</span>)</div>
          <div class="grid-2">
            <div class="field"><label>كلمة المرور / الـ PIN الحالي ${isForced ? '*' : ''}</label><input type="password" id="cr-old" dir="ltr" ${isForced ? 'required' : ''} autocomplete="current-password" /></div>
            <div class="field"><label>كلمة المرور الجديدة ${isForced ? '*' : '(اختياري)'}</label><input type="text" id="cr-new" dir="ltr" ${isForced ? 'required' : ''} placeholder="مثال: Paramind2026" autocomplete="new-password" /></div>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            ${!isForced ? `<button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>` : ''}
            <button type="submit" id="btn-cr-save" class="btn btn-gold">💾 حفظ التحديثات</button>
          </div>
        </form>
      `);
    },
    async submitCreds(e, isForced) {
      e.preventDefault();
      const newPwd = document.getElementById('cr-new').value.trim();
      const oldPwd = document.getElementById('cr-old').value.trim();
      if (newPwd) {
        if (!oldPwd) {
          toast('يرجى إدخال رمز الدخول / كلمة المرور الحالية أولاً.', 'warn');
          return;
        }
        if (newPwd.length < 6 || newPwd.length > 32 || !/\d/.test(newPwd) || !/[a-zA-Z\u0621-\u064A]/.test(newPwd)) {
          toast('كلمة المرور يجب أن تكون من 6 إلى 32 خانة وتحتوي على أرقام وأحرف معاً.', 'warn');
          return;
        }
      } else if (isForced) {
        toast('يرجى إدخال كلمة المرور الجديدة.', 'warn');
        return;
      }

      const btn = document.getElementById('btn-cr-save');
      if (btn) btn.disabled = true;
      try {
        const res = await api('updateCredentials', {
          phone: document.getElementById('cr-phone').value.trim(),
          gov: document.getElementById('cr-gov').value.trim(),
          spec: document.getElementById('cr-spec').value.trim(),
          mbti: document.getElementById('cr-mbti').value.trim(),
          oldPassword: oldPwd,
          newPassword: newPwd
        });
        if (res.user) state.currentUser = res.user;
        PM.closeModal();
        toast('تم تحديث بياناتك وكلمة المرور بنجاح ✅', 'ok');
        await autoSyncSeedSignatures();
        dashData = null;
        PM.navigate('profile');
      } catch (err) {
        toast(err.message, 'err');
        if (btn) btn.disabled = false;
      }
    },
    async openStoryModal() {
      let existing = (state.currentUser.hrMeta && state.currentUser.hrMeta.myStory) || null;
      if (!existing) {
        try {
          const kw = await api('getKudosWall', {});
          const mine = (kw.stories || []).find((s) => s.uid === state.currentUser.uid);
          if (mine && mine.story) existing = mine.story;
        } catch (e) {}
      }
      const st = existing || {};
      PM.openModal(`
        <h3 class="card-title">✍️ قصتي وبصمتي في مبادرة PARAMIND</h3>
        <form onsubmit="PM.pages.profile.saveStory(event)">
          <div class="field"><label>لماذا انضممت إلى PARAMIND؟</label><textarea id="st-why" rows="2">${esc(st.whyJoined || '')}</textarea></div>
          <div class="field"><label>لحظة أو إنجاز لا يُنسى في رحلتك</label><textarea id="st-mom" rows="2">${esc(st.unforgettableMoment || '')}</textarea></div>
          <div class="field"><label>أبرز مهارة اكتسبتها</label><input type="text" id="st-skl" value="${esc(st.skillGained || '')}" /></div>
          <div class="field"><label>طموحك المستقبلي</label><input type="text" id="st-gol" value="${esc(st.futureGoal || '')}" /></div>
          <label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;">
            <input type="checkbox" id="st-pub" ${st.isPublicToCadre !== false ? 'checked' : ''} />
            <span>عرض قصتي في حائط الامتنان والقصص للكوادر</span>
          </label>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-gold">💾 حفظ قصتي</button>
          </div>
        </form>
      `);
    },
    async saveStory(e) {
      e.preventDefault();
      try {
        const res = await api('saveMyBioAndStory', {
          myStory: {
            whyJoined: document.getElementById('st-why').value.trim(),
            unforgettableMoment: document.getElementById('st-mom').value.trim(),
            skillGained: document.getElementById('st-skl').value.trim(),
            futureGoal: document.getElementById('st-gol').value.trim(),
            isPublicToCadre: Boolean(document.getElementById('st-pub').checked)
          }
        });
        if (res.user) state.currentUser = res.user;
        PM.closeModal();
        toast('تم حفظ قصتك وبصمتك بنجاح ✨', 'ok');
      } catch (err) {
        toast(err.message, 'err');
      }
    },
    async openTrainerBioModal() {
      let existing = (state.currentUser.hrMeta && state.currentUser.hrMeta.trainerProfile) || null;
      if (!existing) {
        try {
          const ts = await api('getTrainersShowcase', {});
          const mine = (ts.trainers || []).find((t) => t.uid === state.currentUser.uid);
          if (mine) existing = mine;
        } catch (e) {}
      }
      const tp = existing || {};
      PM.openModal(`
        <h3 class="card-title">🎓 ملف المدرب الاحترافي (يظهر في واجهة المدربين)</h3>
        <form onsubmit="PM.pages.profile.saveTrainerBio(event)">
          <div class="grid-2">
            <div class="field"><label>العنوان التعريفي (Headline)</label><input type="text" id="tb-hl" value="${esc(tp.headline || '')}" placeholder="مثال: مدرب مهارات قيادية وتواصل" /></div>
            <div class="field"><label>التخصص التدريبي</label><input type="text" id="tb-sp" value="${esc(tp.specialty || state.currentUser.spec || '')}" /></div>
            <div class="field"><label>سنوات الخبرة</label><input type="text" id="tb-ex" value="${esc(tp.experienceYears || '')}" placeholder="مثال: 4 سنوات" /></div>
            <div class="field"><label>رابط LinkedIn</label><input type="url" id="tb-li" dir="ltr" value="${esc(tp.linkedinUrl || '')}" /></div>
          </div>
          <div class="field"><label>نبذة مهنية موجزة</label><textarea id="tb-bio" rows="3">${esc(tp.bio || '')}</textarea></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-gold">💾 حفظ ملف المدرب</button>
          </div>
        </form>
      `);
    },
    async saveTrainerBio(e) {
      e.preventDefault();
      try {
        const res = await api('saveMyBioAndStory', {
          trainerProfile: {
            headline: document.getElementById('tb-hl').value.trim(),
            specialty: document.getElementById('tb-sp').value.trim(),
            experienceYears: document.getElementById('tb-ex').value.trim(),
            linkedinUrl: document.getElementById('tb-li').value.trim(),
            bio: document.getElementById('tb-bio').value.trim()
          }
        });
        if (res.user) state.currentUser = res.user;
        PM.closeModal();
        toast('تم تحديث ملفك التدريبي بنجاح 🎓', 'ok');
      } catch (err) {
        toast(err.message, 'err');
      }
    },
    async downloadOfficialPortfolioPdf() {
      const btn = document.getElementById('btn-srv-pdf');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ جارٍ التوليد...'; }
      try {
        const res = await api('generateVolunteerPortfolioPdf', {});
        toast('تم توليد ملف الإنجاز PDF وحفظه في Drive ✅', 'ok');
        if (isSafeHttpUrl(res.pdfUrl)) window.open(res.pdfUrl, '_blank', 'noopener,noreferrer');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '📄 PDF الرسمي'; }
      }
    },
    printPortfolio() {
      const u = state.currentUser;
      const pf = (dashData && dashData.portfolioSummary) || {};
      const wsList = pf.workshopsList || [];
      const certs = pf.certificates || [];

      openPrintableReport({
        title: 'ملف الإنجاز التطوعي الرسمي (Volunteer Portfolio)',
        subtitle: 'وثيقة معتمدة تلخص المشاركات والورش والساعات التطوعية والشهادات الممنوحة',
        signatureMode: 'FOUNDERS_ONLY',
        metaPairs: [
          ['الاسم الكامل', u.fullName],
          ['الرقم الوظيفي', u.empCode],
          ['القسم والرتبة', u.department + ' — ' + (u.subRole || state.permissions.roleTitleAr)],
          ['تاريخ الانضمام', u.joinedAt || '—'],
          ['الورش الفعلية / الساعات', (pf.regularWorkshopsCount || u.workshopsCount || 0) + ' ورشة (' + (pf.regularTotalHours || u.totalHours || 0) + ' س)'],
          ['التجريبية / النقاط', (pf.trialWorkshopsCount || u.trialWorkshopsCount || 0) + ' ورشة (' + Number(u.points || 0) + ' نقطة)']
        ],
        bodyHtml: `
          <div class="pm-psec">أولاً: سجل المشاركات والأدوار في الورش التدريبية</div>
          ${wsList.length ? `<table><thead><tr><th>#</th><th>الورشة</th><th>التاريخ</th><th>المسار</th><th>النوع</th><th>الدور</th><th>الساعات</th></tr></thead><tbody>
            ${wsList.map((w, i) => `<tr><td>${i + 1}</td><td><b>${esc(w.title)}</b></td><td>${esc(w.wsDate)}</td><td>${esc(w.track)}</td><td>${esc(w.workshopKind === 'INTERNAL_TRIAL' ? 'تجريبية' : 'فعلية')}</td><td>${esc(w.roleInWorkshop)}</td><td>${esc(w.hours)}</td></tr>`).join('')}
          </tbody></table>` : '<p>لا توجد ورش موثقة حتى الآن.</p>'}
          <div class="pm-psec">ثانياً: الشهادات المعتمدة الصادرة (${certs.length})</div>
          ${certs.length ? `<table><thead><tr><th>التسلسل</th><th>النوع</th><th>الورشة</th><th>التاريخ</th></tr></thead><tbody>
            ${certs.map((c) => `<tr><td dir="ltr"><b>${esc(c.certSerial)}</b></td><td>${esc(c.certType)}</td><td>${esc(c.wsTitle || '—')}</td><td>${esc(c.issueDate)}</td></tr>`).join('')}
          </tbody></table>` : '<p>لا توجد شهادات مسجلة حتى الآن.</p>'}
        `
      });
    }
  });
})();