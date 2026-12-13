// ============================================================================
// PARAMIND OS v4.2 — mod_auth_profile.js (FIXED & HARDENED)
// المهمة: تسجيل الدخول، مؤشر استعادة الجلسة، التحقق العام، والملف الشخصي
// ============================================================================

(function () {
  const { esc, toast, api, state, applyBootstrap, roleLabel, getSignatureUrl } = window.PM;

  let authTab = 'login';
  let sigCanvasCtx = null;
  let sigDrawing = false;
  let sigDirty = false;

  function exportSafeSignatureDataUrl(canvas) {
    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length <= 45000) return dataUrl;
    const tmp = document.createElement('canvas');
    tmp.width = Math.round(canvas.width * 0.7);
    tmp.height = Math.round(canvas.height * 0.7);
    tmp.getContext('2d').drawImage(canvas, 0, 0, tmp.width, tmp.height);
    dataUrl = tmp.toDataURL('image/png');
    return dataUrl;
  }

  window.PM.registerPage('_auth', {
    title: 'تسجيل الدخول',
    icon: '🔐',
    render() {
      if (state.restoringSession) {
        return `
          <div class="auth-card" style="text-align:center;padding:40px 24px;">
            <img src="icon-512.png" alt="PARAMIND" class="brand-logo-lg" onerror="this.style.display='none';" />
            <h2 class="gold-text" style="margin:14px 0 8px;">PARAMIND OS</h2>
            <div style="margin:18px 0;"><span class="spinner"></span></div>
            <div style="font-weight:800;color:var(--gold-light);margin-bottom:6px;">⏳ جارٍ التحقق من الجلسة والمزامنة مع السحابة...</div>
            <div class="muted">يرجى الانتظار لحظة</div>
          </div>
        `;
      }

      return `
        <div class="auth-card">
          <div class="brand-center">
            <img src="icon-512.png" alt="PARAMIND" class="brand-logo-lg" onerror="this.style.display='none';" />
            <h1 class="gold-text" style="margin:10px 0 4px;font-size:24px;font-weight:900;">PARAMIND OS</h1>
            <div class="muted">منظومة الإدارة والجودة والتدريب — معرفة بلا حدود.. إنسان بلا قيود</div>
          </div>

          <div class="tabs-bar" style="justify-content:center;">
            <button class="tab-btn ${authTab === 'login' ? 'active' : ''}" onclick="PM.pages._auth.switchTab('login')">🔐 دخول الكوادر والمدربين</button>
            <button class="tab-btn ${authTab === 'verify' ? 'active' : ''}" onclick="PM.pages._auth.switchTab('verify')">🏅 التحقق من الشهادات</button>
          </div>

          ${authTab === 'login' ? `
            <form id="pm-login-form" onsubmit="PM.pages._auth.handleLogin(event)">
              <div class="field">
                <label>البريد الإلكتروني أو الرقم الوظيفي (مثل AP-001)</label>
                <input type="text" id="login-ident" required placeholder="example@gmail.com أو AP-001" dir="ltr" autocomplete="username" />
              </div>
              <div class="field">
                <label>رمز المرور (PIN أو كلمة المرور المركبة)</label>
                <div style="display:flex;gap:8px;">
                  <input type="password" id="login-pin" required placeholder="••••" dir="ltr" autocomplete="current-password" />
                  <button type="button" class="btn btn-outline btn-sm" onclick="const el=document.getElementById('login-pin');el.type=el.type==='password'?'text':'password';">👁️</button>
                </div>
              </div>
              <div id="login-error-box" class="badge b-err hidden" style="width:100%;justify-content:center;padding:8px;margin-bottom:12px;border-radius:10px;white-space:normal;text-align:center;"></div>
              <button type="submit" id="btn-login-submit" class="btn btn-gold" style="width:100%;padding:12px;font-size:15px;">
                تسجيل الدخول إلى المنظومة
              </button>
            </form>
          ` : `
            <form onsubmit="PM.pages._auth.handleVerify(event)">
              <div class="field">
                <label>الرقم التسلسلي للشهادة (مثال: PM-2026-0001)</label>
                <input type="text" id="verify-serial-input" required placeholder="PM-2026-0001" dir="ltr" />
              </div>
              <button type="submit" id="btn-verify-submit" class="btn btn-gold" style="width:100%;padding:11px;">
                🔍 فحص والتحقق الفوري
              </button>
            </form>
            <div id="verify-result-box" style="margin-top:14px;"></div>
          `}
        </div>
      `;
    },
    onMount() {
      if (state.restoringSession) return;
      const params = new URLSearchParams(window.location.search);
      const vSerial = params.get('verify');
      if (vSerial && authTab !== 'verify') {
        authTab = 'verify';
        PM.renderShell();
        setTimeout(() => {
          const inp = document.getElementById('verify-serial-input');
          if (inp) {
            inp.value = vSerial;
            this.runVerify(vSerial);
          }
        }, 60);
      }
    },
    switchTab(tab) {
      authTab = tab;
      PM.renderShell();
    },
    async handleLogin(e) {
      e.preventDefault();
      const ident = document.getElementById('login-ident').value.trim();
      const pin = document.getElementById('login-pin').value.trim();
      const errBox = document.getElementById('login-error-box');
      const btn = document.getElementById('btn-login-submit');
      if (errBox) errBox.classList.add('hidden');
      btn.disabled = true;
      btn.textContent = '⏳ جارٍ التحقق والمزامنة...';

      const isEmail = ident.indexOf('@') !== -1;
      const authObj = isEmail ? { email: ident, pin: pin } : { uid: ident, pin: pin };

      try {
        const res = await api('login', {}, authObj);
        applyBootstrap(res, authObj);
        await autoSyncInitialSignaturesIfNeeded();
        toast('مرحباً بك، ' + res.currentUser.name + ' ✨', 'ok');
        PM.renderShell();
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        }
        btn.disabled = false;
        btn.textContent = 'تسجيل الدخول إلى المنظومة';
      }
    },
    async handleVerify(e) {
      e.preventDefault();
      const serial = document.getElementById('verify-serial-input').value.trim();
      await this.runVerify(serial);
    },
    async runVerify(serial) {
      const box = document.getElementById('verify-result-box');
      if (!box) return;
      box.innerHTML = '<div style="text-align:center;padding:14px;"><span class="spinner"></span></div>';
      try {
        const res = await PM.verifyCertPublic(serial);
        if (res.valid && res.certificate) {
          const c = res.certificate;
          box.innerHTML = `
            <div class="card" style="border-color:var(--ok);background:rgba(16,185,129,0.12);margin:0;">
              <div style="font-weight:900;color:#6ee7b7;margin-bottom:8px;">✅ شهادة أصلية ومعتمدة من مبادرة PARAMIND</div>
              <div style="font-size:13px;line-height:1.9;">
                <div><b>الاسم:</b> ${esc(c.recipientName)}</div>
                <div><b>الورشة:</b> ${esc(c.wsTitle)}</div>
                <div><b>الدور:</b> ${esc(c.role)}</div>
                <div><b>تاريخ الإصدار:</b> ${esc(c.issueDate)}</div>
                <div><b>الرقم التسلسلي:</b> <span class="mono">${esc(c.serial)}</span></div>
              </div>
              ${c.driveUrl ? `<div style="margin-top:10px;"><a href="${esc(c.driveUrl)}" target="_blank" class="btn btn-emerald btn-sm">📄 فتح نسخة الشهادة PDF</a></div>` : ''}
            </div>`;
        } else {
          box.innerHTML = `<div class="card" style="border-color:var(--err);background:rgba(239,68,68,0.12);margin:0;"><b style="color:#fca5a5;">❌ ${esc(res.message || res.error || 'الشهادة غير صالحة أو ملغاة.')}</b></div>`;
        }
      } catch (err) {
        box.innerHTML = `<div class="badge b-err" style="width:100%;padding:10px;white-space:normal;">تعذر الفحص: ${esc(err.message)}</div>`;
      }
    }
  });

  async function autoSyncInitialSignaturesIfNeeded() {
    const u = state.currentUser;
    const fb = window.PARAMIND_SIGNATURES || {};
    if (!u || u.role !== 'FOUNDER') return;
    const list = [];
    if (fb.alaa && (!state.signatures['AP-001'] || !state.signatures['AP-001'].dataUrl)) {
      list.push({ uid: 'AP-001', name: 'علاء عمر احمد مرزوق', roleLabel: 'مؤسس المبادرة', dataUrl: fb.alaa });
    }
    if (fb.aseel && (!state.signatures['AP-002'] || !state.signatures['AP-002'].dataUrl)) {
      list.push({ uid: 'AP-002', name: 'اسيل بهاء الدين احمد ربيع', roleLabel: 'مؤسسة المبادرة', dataUrl: fb.aseel });
    }
    if (fb.marwa && (!state.signatures['AP-006'] || !state.signatures['AP-006'].dataUrl)) {
      list.push({ uid: 'AP-006', name: 'مروى محمود خالد ابو ربيع', roleLabel: 'رئيسة قسم التقييم والمتابعة', dataUrl: fb.marwa });
    }
    if (!list.length) return;
    try {
      const res = await api('syncSignaturesBatch', { signatures: list });
      if (res.signatures) state.signatures = res.signatures;
    } catch (e) {}
  }

  PM.registerPage('profile', {
    title: 'لوحتي وملفي الشخصي',
    icon: '🪪',
    render() {
      const u = state.currentUser;
      const hr = u.hrMeta || {};
      const el = u.eligibility || { eligible: false, checks: {} };
      const ch = el.checks || {};
      const canSign = ['FOUNDER', 'LEADER', 'ME_LEADER', 'TRAINER'].includes(u.role) || Boolean(hr.isTrainer);
      const mySig = getSignatureUrl(u.uid);

      const statusBadge = u.status === 'ACTIVE'
        ? '<span class="badge b-ok">نشط في المنظومة</span>'
        : (u.status === 'ON_LEAVE' ? '<span class="badge b-warn">في إجازة هادئة</span>' : '<span class="badge b-err">' + esc(u.status) + '</span>');

      const chkItem = (ok, label) => `<div style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:10px;background:rgba(11,4,22,0.55);border:1px solid ${ok ? 'rgba(16,185,129,0.4)' : 'rgba(245,158,11,0.3)'};">
        <span>${ok ? '✅' : '⏳'}</span>
        <span style="font-size:12.5px;font-weight:700;color:${ok ? '#6ee7b7' : '#fcd34d'};">${esc(label)}</span>
      </div>`;

      return `
        <div class="grid-4" style="margin-bottom:16px;">
          <div class="kpi-box">
            <div><div class="kpi-lbl">رصيد النقاط التراكمي</div><div class="kpi-num">${Number(u.points || 0)}</div></div>
            <span class="badge b-gold">نقطة</span>
          </div>
          <div class="kpi-box">
            <div><div class="kpi-lbl">التنبيهات والإنذارات</div>
              <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
                <span class="badge b-ok">أخضر: ${u.greenWarnings || 0}/5</span>
                <span class="badge b-warn">أصفر: ${u.yellowWarnings || 0}/3</span>
                <span class="badge b-err">أحمر: ${u.redWarnings || 0}</span>
              </div>
            </div>
          </div>
          <div class="kpi-box">
            <div><div class="kpi-lbl">الورش التجريبية المنجزة</div><div class="kpi-num">${Number(hr.trialWorkshopsCount || 0)}</div></div>
            <span class="badge ${hr.probationStatus === 'APPROVED' ? 'b-ok' : 'b-info'}">${hr.probationStatus === 'APPROVED' ? 'مثبّت' : 'تحت التجربة'}</span>
          </div>
          <div class="kpi-box">
            <div><div class="kpi-lbl">${u.role === 'LEADER' || u.role === 'ME_LEADER' ? 'متوسط التقييم القيادي' : 'حالة العضوية'}</div>
              <div class="kpi-num" style="font-size:20px;">${(u.role === 'LEADER' || u.role === 'ME_LEADER') ? (u.leaderScore || 0) + ' / 10' : statusBadge}</div>
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">🪪 البطاقة التعريفية الرسمية</h3>
              ${statusBadge}
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;font-size:13px;">
              <div><span class="muted">الاسم الكامل:</span><br><b>${esc(u.name)}</b></div>
              <div><span class="muted">الرقم الوظيفي:</span><br><b class="mono gold-text">${esc(u.uid)}</b></div>
              <div><span class="muted">القسم:</span><br><b>${esc(u.department)}</b></div>
              <div><span class="muted">المسمى الوظيفي:</span><br><b>${esc(u.title)}</b></div>
              <div><span class="muted">الصلاحية:</span><br><b>${esc(roleLabel(u.role))}</b></div>
              <div><span class="muted">تاريخ الانضمام:</span><br><b>${esc(u.joinDate || '—')}</b></div>
              <div><span class="muted">المحافظة:</span><br><b>${esc(u.gov || '—')}</b></div>
              <div><span class="muted">التخصص / MBTI:</span><br><b>${esc(u.spec || '—')} (${esc(u.mbti || '—')})</b></div>
              <div style="grid-column:1 / -1;word-break:break-word;">
                <span class="muted">البريد الإلكتروني:</span> <b dir="ltr">${esc(u.email)}</b>
                <br><span class="muted">الهاتف:</span> <b dir="ltr">${esc(u.phone || '—')}</b>
              </div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:12px;border-top:1px solid var(--border-soft);">
              <button class="btn ${u.status === 'ON_LEAVE' ? 'btn-emerald' : 'btn-outline'} btn-sm" onclick="PM.pages.profile.toggleLeave()">
                ${u.status === 'ON_LEAVE' ? '☀️ إنهاء الإجازة والعودة للنشاط' : '🌙 تفعيل الإجازة الهادئة'}
              </button>
              <button class="btn btn-outline btn-sm" onclick="PM.pages.profile.openChangePasswordModal()">🔑 تغيير كلمة المرور</button>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">🏅 مسار الأهلية للترقية ومدونة السلوك</h3>
              <span class="badge ${el.eligible ? 'b-ok' : 'b-warn'}">${el.eligible ? 'مؤهل للترقية' : 'قيد الاستكمال'}</span>
            </div>
            <div class="grid-2" style="gap:8px;margin-bottom:14px;">
              ${chkItem(ch.points15, 'تحقيق 15 نقطة فأكثر (' + (u.points || 0) + '/15)')}
              ${chkItem(ch.noYellowRedWarnings, 'سجل خالٍ من الإنذار الأصفر والأحمر')}
              ${chkItem(ch.probationApproved, 'اجتياز فترة التجربة والاعتماد')}
              ${chkItem(ch.codeOfConductSigned, 'توقيع مدونة السلوك المهنية')}
            </div>

            ${!hr.codeOfConductSigned ? `
              <div style="background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.4);border-radius:12px;padding:12px;margin-bottom:12px;">
                <div style="font-weight:800;color:#fcd34d;margin-bottom:4px;">📜 التعهد بمدونة السلوك المهنية:</div>
                <p class="muted" style="margin:0 0 10px;font-size:12px;">أتعهد بالالتزام بالسرية التامة للبيانات، الاحترام المتبادل، تنفيذ المهام المسندة في مواعيدها، والالتزام باللائحة المعتمدة لمبادرة PARAMIND.</p>
                <button class="btn btn-gold btn-sm" onclick="PM.pages.profile.signCodeOfConduct()">✍️ أوافق وأوقّع مدونة السلوك إلكترونياً</button>
              </div>
            ` : ''}

            <button class="btn btn-outline btn-sm" onclick="PM.pages.profile.requestPromotion()">
              🚀 تقديم طلب ترقية رسمي للإدارة العليا
            </button>
          </div>
        </div>

        ${canSign ? `
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">✒️ توقيعي الإلكتروني الرسمي (للتقارير والشهادات)</h3>
              <span class="badge b-gold">متاح للقادة والمدربين والمؤسسين</span>
            </div>
            <div class="grid-2">
              <div>
                <p class="muted" style="margin-top:0;">ارسم توقيعك بالماوس أو بإصبعك داخل اللوحة البيضاء، أو ارفع صورة توقيع واضحة:</p>
                <div class="sig-pad-wrap">
                  <canvas id="profile-sig-canvas" class="sig-canvas" width="380" height="150"></canvas>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">
                  <button type="button" id="btn-prof-sig-save" class="btn btn-gold btn-sm" onclick="PM.pages.profile.saveCanvasSig()">💾 حفظ التوقيع في السحابة</button>
                  <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.profile.clearCanvas()">🧹 مسح اللوحة</button>
                  <label class="btn btn-outline btn-sm" style="margin:0;cursor:pointer;">
                    📤 رفع صورة توقيع
                    <input type="file" accept="image/*" class="hidden" onchange="PM.pages.profile.uploadSigImage(event)" />
                  </label>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(11,4,22,0.55);border:1px solid var(--border-soft);border-radius:14px;padding:16px;">
                <div class="muted" style="margin-bottom:8px;">التوقيع المحفوظ حالياً في ملفك:</div>
                ${mySig ? `<div style="background:#fff;padding:10px 18px;border-radius:10px;border:1px solid var(--gold);"><img src="${esc(mySig)}" style="max-height:95px;max-width:260px;" /></div>` : '<span class="badge b-warn">لم يتم حفظ توقيع بعد</span>'}
              </div>
            </div>
          </div>
        ` : ''}

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📜 السجل التراكمي للأحداث والنقاط</h3>
            <span class="badge b-info">${(u.history || []).length} سجل</span>
          </div>
          ${(u.history && u.history.length)
            ? `<ul style="margin:0;padding-right:20px;line-height:1.9;font-size:13px;">${u.history.map(h => `<li>${esc(h)}</li>`).join('')}</ul>`
            : '<p class="muted">لا توجد حركات مسجلة في السجل بعد.</p>'}
        </div>
      `;
    },
    onMount() {
      const canvas = document.getElementById('profile-sig-canvas');
      if (!canvas) return;
      sigCanvasCtx = canvas.getContext('2d');
      sigCanvasCtx.lineWidth = 2.6;
      sigCanvasCtx.lineCap = 'round';
      sigCanvasCtx.lineJoin = 'round';
      sigCanvasCtx.strokeStyle = '#111827';
      sigDirty = false;

      const getPos = (e) => {
        const rect = canvas.getBoundingClientRect();
        return { x: (e.clientX - rect.left) * (canvas.width / rect.width), y: (e.clientY - rect.top) * (canvas.height / rect.height) };
      };

      canvas.onpointerdown = (e) => {
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        sigDrawing = true;
        sigDirty = true;
        const p = getPos(e);
        sigCanvasCtx.beginPath();
        sigCanvasCtx.moveTo(p.x, p.y);
      };
      canvas.onpointermove = (e) => {
        if (!sigDrawing) return;
        const p = getPos(e);
        sigCanvasCtx.lineTo(p.x, p.y);
        sigCanvasCtx.stroke();
      };
      canvas.onpointerup = () => { sigDrawing = false; };
      canvas.onpointercancel = () => { sigDrawing = false; };
    },
    clearCanvas() {
      const canvas = document.getElementById('profile-sig-canvas');
      if (!canvas || !sigCanvasCtx) return;
      sigCanvasCtx.clearRect(0, 0, canvas.width, canvas.height);
      sigDirty = false;
    },
    uploadSigImage(evt) {
      const file = evt.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.getElementById('profile-sig-canvas');
          if (!canvas || !sigCanvasCtx) return;
          sigCanvasCtx.clearRect(0, 0, canvas.width, canvas.height);
          const ratio = Math.min(canvas.width / img.width, canvas.height / img.height);
          const w = img.width * ratio;
          const h = img.height * ratio;
          sigCanvasCtx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
          sigDirty = true;
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    },
    async saveCanvasSig() {
      const canvas = document.getElementById('profile-sig-canvas');
      if (!canvas || !sigDirty) {
        toast('ارسم توقيعك أو ارفع صورة أولاً قبل الحفظ.', 'warn');
        return;
      }
      const btn = document.getElementById('btn-prof-sig-save');
      if (btn) btn.disabled = true;
      const dataUrl = exportSafeSignatureDataUrl(canvas);
      try {
        const res = await api('saveSignature', { imageDataUrl: dataUrl });
        if (res.signature) state.signatures[res.uid] = res.signature;
        toast('تم حفظ توقيعك الإلكتروني واعتماده بنجاح ✅', 'ok');
        PM.navigate('profile');
      } catch (e) {
        toast(e.message, 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    },
    async signCodeOfConduct() {
      try {
        const res = await api('signCodeOfConduct', {});
        state.currentUser = Object.assign(state.currentUser, res.user, { eligibility: res.eligibility });
        toast('تم توقيع مدونة السلوك بنجاح ✅', 'ok');
        PM.navigate('profile');
      } catch (e) { toast(e.message, 'err'); }
    },
    async toggleLeave() {
      const u = state.currentUser;
      const next = u.status === 'ON_LEAVE' ? 'ACTIVE' : 'ON_LEAVE';
      const msg = next === 'ON_LEAVE'
        ? 'هل تريد تفعيل الإجازة الهادئة؟ سيتم استثناؤك مؤقتاً من التوزيع التلقائي للطابور.'
        : 'هل تريد إنهاء الإجازة والعودة إلى الحالة النشطة؟';
      if (!confirm(msg)) return;
      try {
        const res = await api('updateUserStatus', { status: next });
        state.currentUser.status = res.user.status;
        toast('تم تحديث الحالة بنجاح.', 'ok');
        PM.navigate('profile');
      } catch (e) { toast(e.message, 'err'); }
    },
    openChangePasswordModal() {
      PM.openModal(`
        <h3 class="card-title" style="margin-bottom:12px;">🔑 تغيير كلمة المرور / PIN</h3>
        <form onsubmit="PM.pages.profile.submitPasswordChange(event)">
          <div class="field">
            <label>كلمة المرور الجديدة (4 خانات فأكثر — يمكنك استخدام حروف وأرقام لزيادة الأمان)</label>
            <input type="text" id="new-pin-inp" required minlength="4" dir="ltr" placeholder="مثال: Pm#2026" />
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-gold">حفظ وتحديث</button>
          </div>
        </form>
      `);
    },
    async submitPasswordChange(e) {
      e.preventDefault();
      const newPin = document.getElementById('new-pin-inp').value.trim();
      try {
        await api('updatePassword', { newPin: newPin });
        state.auth.pin = newPin;
        localStorage.setItem('paramind_os_v4_session', JSON.stringify(state.auth));
        PM.closeModal();
        toast('تم تحديث كلمة المرور بنجاح ✅', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    },
    async requestPromotion() {
      const note = prompt('أضف ملاحظة أو مبرر قصير لطلب الترقية (اختياري):', 'أتممت المتطلبات وأطلب المراجعة للترقية');
      if (note === null) return;
      try {
        const res = await api('addPointsWarning', { type: 'PROMOTION_REQUEST', reason: note });
        if (res.user) state.currentUser.history = res.user.history;
        toast('تم إرسال طلب الترقية للإدارة العليا بنجاح 🚀', 'ok');
        PM.navigate('profile');
      } catch (err) { toast(err.message, 'err'); }
    }
  });
})();