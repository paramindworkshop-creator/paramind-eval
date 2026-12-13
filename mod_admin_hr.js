// ============================================================================
// PARAMIND OS v4.2 — mod_admin_hr.js (FIXED & SYNCED)
// المهمة: غرفة تحكم المؤسسين الشاملة (HR السري، الصلاحيات، الأسئلة، الخروج، الإعدادات)
// ============================================================================

(function () {
  const { esc, toast, api, state, loadModule, roleLabel, getChiefMeInfo } = window.PM;

  let admTab = 'users'; // users | chief | questions | offboarding | settings
  let userSearch = '';
  let offList = [];
  let chiefCtx = null;
  let chiefDrawing = false;
  let chiefDirty = false;

  function secNorm(s) {
    const str = String(s || '');
    if (str === 'SEC1' || str.indexOf('الأول') !== -1) return 'SEC1';
    if (str === 'SEC2' || str.indexOf('الثاني') !== -1) return 'SEC2';
    if (str === 'SEC3' || str.indexOf('الثالث') !== -1) return 'SEC3';
    return 'OPEN';
  }

  function resizeDataUrl(dataUrl, maxW, maxH, cb) {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      cb(c.toDataURL('image/png'));
    };
    img.onerror = () => cb(dataUrl);
    img.src = dataUrl;
  }

  function safeJsonParse(raw, fallback) {
    if (!raw) return fallback;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(String(raw)); } catch (e) { return fallback; }
  }

  PM.registerPage('admin_hr', {
    title: 'غرفة تحكم المؤسسين',
    icon: '⚙️',
    render() {
      if (!state.currentUser || state.currentUser.role !== 'FOUNDER') {
        return `<div class="card"><div class="badge b-err">⛔ هذه الغرفة محصورة بالإدارة العليا (المؤسسين) فقط.</div></div>`;
      }
      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">⚙️ غرفة تحكم المؤسسين الشاملة (Master Admin & HR)</h2>
              <div class="muted">صلاحية مطلقة لتعديل أي عضو أو ملف HR سري أو سؤال أو إعداد مباشرة من الموقع.</div>
            </div>
          </div>
          <div class="tabs-bar">
            <button class="tab-btn ${admTab === 'users' ? 'active' : ''}" onclick="PM.pages.admin_hr.setTab('users')">👥 الكوادر وملفات HR (${state.users.length})</button>
            <button class="tab-btn ${admTab === 'chief' ? 'active' : ''}" onclick="PM.pages.admin_hr.setTab('chief')">✒️ تبديل رئيس التقييم</button>
            <button class="tab-btn ${admTab === 'questions' ? 'active' : ''}" onclick="PM.pages.admin_hr.setTab('questions')">📝 بنك الأسئلة (${state.evalQuestions.length})</button>
            <button class="tab-btn ${admTab === 'offboarding' ? 'active' : ''}" onclick="PM.pages.admin_hr.setTab('offboarding')">🚫 المغادرون والقائمة السوداء</button>
            <button class="tab-btn ${admTab === 'settings' ? 'active' : ''}" onclick="PM.pages.admin_hr.setTab('settings')">🛠️ الإعدادات والنسخ الاحتياطي</button>
          </div>
          <div id="adm-body">${this.renderBody()}</div>
        </div>
      `;
    },
    onMount() {
      if (!state.currentUser || state.currentUser.role !== 'FOUNDER') return;
      if (admTab === 'offboarding') this.loadOffboarding(false);
      if (admTab === 'chief') this.mountChiefCanvas();
    },
    setTab(t) { admTab = t; PM.navigate('admin_hr'); },

    renderBody() {
      if (admTab === 'users') return this.renderUsers();
      if (admTab === 'chief') return this.renderChief();
      if (admTab === 'questions') return this.renderQuestions();
      if (admTab === 'offboarding') return `<div id="adm-off-box"><div style="text-align:center;padding:20px;"><span class="spinner"></span></div></div>`;
      return this.renderSettings();
    },

    // -------- 1. إدارة الكوادر وملفات HR السرية --------
    buildUserRowsHtml() {
      const q = userSearch.trim().toLowerCase();
      const filtered = state.users.filter(u =>
        !q ||
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.uid || '').toLowerCase().includes(q) ||
        String(u.department || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q)
      );
      if (!filtered.length) {
        return '<tr><td colspan="7" style="text-align:center;padding:20px;" class="muted">لا توجد نتائج مطابقة للبحث.</td></tr>';
      }
      return filtered.map(u => `
        <tr>
          <td class="mono"><b style="color:var(--gold-light);">${esc(u.uid)}</b><br><span class="muted" style="font-size:11px;">PIN: ${esc(u.pin || '—')}</span></td>
          <td><b>${esc(u.name)}</b><br><span class="muted" style="font-size:11px;">${esc(u.department)} • ${esc(u.title)}</span></td>
          <td><span class="badge b-info">${esc(roleLabel(u.role))}</span></td>
          <td>
            <button type="button" class="btn btn-sm ${u.isMemberEvaluator ? 'btn-emerald' : 'btn-outline'}" onclick="PM.pages.admin_hr.quickToggleMemEval('${esc(u.uid)}')">
              ${u.isMemberEvaluator ? '✓ مقيّم أعضاء' : 'ورش فقط'}
            </button>
          </td>
          <td><b>${Number(u.points || 0)}</b> نقطة<br><span class="muted" style="font-size:11px;">🟢${u.greenWarnings || 0} 🟡${u.yellowWarnings || 0} 🔴${u.redWarnings || 0}</span></td>
          <td><span class="badge ${u.status === 'ACTIVE' ? 'b-ok' : (u.status === 'ON_LEAVE' ? 'b-warn' : 'b-err')}">${esc(u.status)}</span></td>
          <td>
            <div style="display:flex;gap:4px;flex-wrap:wrap;">
              <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.admin_hr.openUserModal('${esc(u.uid)}')">✏️ تعديل + HR</button>
              ${u.role !== 'FOUNDER' ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.admin_hr.openOffboardWizard('${esc(u.uid)}')">🚪 خروج</button>` : ''}
            </div>
          </td>
        </tr>`).join('');
    },
    renderUsers() {
      return `
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <input type="text" id="adm-users-search" style="max-width:340px;" placeholder="🔍 بحث بالاسم، الرقم الوظيفي، القسم..." value="${esc(userSearch)}" oninput="PM.pages.admin_hr.onSearchUsers(this.value)" />
          <button type="button" class="btn btn-gold" onclick="PM.pages.admin_hr.openUserModal()">➕ إضافة عضو / مدرب جديد</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>الرمز / PIN</th><th>الاسم والقسم</th><th>الرتبة</th><th>مقيّم أعضاء؟</th><th>النقاط والإنذارات</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody id="adm-users-tbody">${this.buildUserRowsHtml()}</tbody>
          </table>
        </div>
      `;
    },
    onSearchUsers(v) {
      userSearch = v;
      const tb = document.getElementById('adm-users-tbody');
      if (tb) tb.innerHTML = this.buildUserRowsHtml();
    },
    async quickToggleMemEval(uid) {
      const u = PM.getUser(uid);
      if (!u) return;
      try {
        await api('saveUser', { uid: u.uid, isMemberEvaluator: !u.isMemberEvaluator });
        u.isMemberEvaluator = !u.isMemberEvaluator;
        toast('تم تحديث صلاحية تقييم الأعضاء لـ ' + u.name + ' ✅', 'ok');
        const tb = document.getElementById('adm-users-tbody');
        if (tb) tb.innerHTML = this.buildUserRowsHtml();
      } catch (e) { toast(e.message, 'err'); }
    },
    openUserModal(uid) {
      const u = uid ? PM.getUser(uid) : null;
      const hr = (u && u.hrMeta) || {};
      PM.openModal(`
        <h3 class="card-title">${u ? '✏️ تعديل شامل + ملف HR السري: ' + esc(u.name) : '➕ إضافة عضو / مدرب جديد'}</h3>
        <form onsubmit="PM.pages.admin_hr.saveUserForm(event)">
          <input type="hidden" id="au-orig-uid" value="${esc(u ? u.uid : '')}" />
          <div class="grid-3">
            <div class="field"><label>الرقم الوظيفي (اتركه فارغاً للتوليد)</label><input type="text" id="au-uid" dir="ltr" value="${esc(u ? u.uid : '')}" /></div>
            <div class="field"><label>الاسم الكامل *</label><input type="text" id="au-name" required value="${esc(u ? u.name : '')}" /></div>
            <div class="field"><label>كلمة المرور / PIN *</label><input type="text" id="au-pin" required dir="ltr" value="${esc(u ? u.pin : '1234')}" /></div>
            <div class="field"><label>البريد الإلكتروني</label><input type="email" id="au-email" dir="ltr" value="${esc(u ? u.email : '')}" /></div>
            <div class="field"><label>الهاتف</label><input type="text" id="au-phone" dir="ltr" value="${esc(u ? u.phone : '')}" /></div>
            <div class="field"><label>المحافظة</label><input type="text" id="au-gov" value="${esc(u ? u.gov : '')}" /></div>
            <div class="field"><label>التخصص</label><input type="text" id="au-spec" value="${esc(u ? u.spec : '')}" /></div>
            <div class="field"><label>MBTI</label><input type="text" id="au-mbti" value="${esc(u ? u.mbti : '')}" /></div>
            <div class="field"><label>تاريخ الانضمام</label><input type="date" id="au-join" value="${esc(u ? u.joinDate : new Date().toISOString().slice(0, 10))}" /></div>
            <div class="field">
              <label>القسم</label>
              <select id="au-dept">
                ${['الإدارة العليا', 'التنسيق والتيسير', 'التصميم', 'التقييم والمتابعة', 'المتطوعون', 'المدربون'].map(d =>
                  `<option value="${d}" ${(u && u.department === d) ? 'selected' : ''}>${d}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>الدور النظامي (Role)</label>
              <select id="au-role">
                ${['MEMBER', 'LEADER', 'ME_EVALUATOR', 'ME_LEADER', 'TRAINER', 'VOLUNTEER', 'FOUNDER'].map(r =>
                  `<option value="${r}" ${(u && u.role === r) ? 'selected' : ''}>${r} — ${roleLabel(r)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>المسمى الوظيفي</label><input type="text" id="au-title" value="${esc(u ? u.title : 'عضو في القسم')}" /></div>
            <div class="field">
              <label>الحالة (للإنهاء استخدم زر 🚪 خروج)</label>
              <select id="au-status">
                ${['ACTIVE', 'ON_LEAVE', 'FROZEN'].map(s => `<option value="${s}" ${(u && u.status === s) ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>النقاط</label><input type="number" id="au-pts" value="${u ? Number(u.points || 0) : 0}" /></div>
            <div class="field">
              <label>فترة التجربة</label>
              <select id="au-prob">
                <option value="APPROVED" ${hr.probationStatus === 'APPROVED' ? 'selected' : ''}>مثبّت (APPROVED)</option>
                <option value="PROBATION" ${hr.probationStatus !== 'APPROVED' ? 'selected' : ''}>تحت التجربة (PROBATION)</option>
              </select>
            </div>
            <div class="field"><label>إنذار أخضر</label><input type="number" id="au-gw" min="0" value="${u ? Number(u.greenWarnings || 0) : 0}" /></div>
            <div class="field"><label>إنذار أصفر</label><input type="number" id="au-yw" min="0" value="${u ? Number(u.yellowWarnings || 0) : 0}" /></div>
            <div class="field"><label>إنذار أحمر</label><input type="number" id="au-rw" min="0" value="${u ? Number(u.redWarnings || 0) : 0}" /></div>
            <div class="field"><label>تقييم الليدر (/10)</label><input type="number" id="au-lscore" step="0.1" min="0" max="10" value="${u ? Number(u.leaderScore || 0) : 0}" /></div>
            <div class="field"><label>ورش التجربة المنجزة</label><input type="number" id="au-trial-ws" min="0" value="${Number(hr.trialWorkshopsCount || 0)}" /></div>
          </div>

          <div style="display:flex;gap:14px;flex-wrap:wrap;margin:6px 0 12px;">
            <label style="display:flex;align-items:center;gap:5px;"><input type="checkbox" id="au-mem-ev" ${(u && u.isMemberEvaluator) ? 'checked' : ''} /> <span>مقيّم أعضاء (isMemberEvaluator)</span></label>
            <label style="display:flex;align-items:center;gap:5px;"><input type="checkbox" id="au-ws-ed" ${(u && u.canEditWorkshopEvals) ? 'checked' : ''} /> <span>تعديل تقييمات الورش</span></label>
            <label style="display:flex;align-items:center;gap:5px;"><input type="checkbox" id="au-is-tr" ${hr.isTrainer ? 'checked' : ''} /> <span>صلاحية مدرب</span></label>
            <label style="display:flex;align-items:center;gap:5px;"><input type="checkbox" id="au-coc" ${hr.codeOfConductSigned ? 'checked' : ''} /> <span>موقّع مدونة السلوك</span></label>
          </div>

          <details open style="background:rgba(11,4,22,0.7);border:1px solid var(--border-gold);border-radius:12px;padding:12px;margin-bottom:12px;">
            <summary style="cursor:pointer;font-weight:800;color:var(--gold-light);margin-bottom:10px;">🔒 ملف الموارد البشرية السري (HR Dossier — يظهر للمؤسسين فقط)</summary>
            <div class="grid-3">
              <div class="field"><label>تاريخ الميلاد</label><input type="text" id="hr-birth" value="${esc(hr.birthDate || '')}" /></div>
              <div class="field"><label>الرقم الوطني</label><input type="text" id="hr-nid" dir="ltr" value="${esc(hr.nationalId || '')}" /></div>
              <div class="field"><label>الجنسية / الجنس</label><input type="text" id="hr-nat" value="${esc((hr.nationality || '') + (hr.gender ? ' - ' + hr.gender : ''))}" /></div>
              <div class="field"><label>الوظيفة</label><input type="text" id="hr-job" value="${esc(hr.job || '')}" /></div>
              <div class="field"><label>حالة المقابلة / الالتحاق</label><input type="text" id="hr-intv" value="${esc(hr.interviewStatus || 'تمت المقابلة')}" /></div>
              <div class="field"><label>الانضباط (مثلاً 10/10)</label><input type="text" id="hr-disc" value="${esc(hr.discipline || '')}" /></div>
              <div class="field"><label>مجال التدريب (إن كان مدرباً)</label><input type="text" id="hr-field" value="${esc(hr.trainingField || '')}" /></div>
              <div class="field"><label>تقييم الشخصية</label><input type="text" id="hr-peval" value="${esc(hr.personalityEval || '')}" /></div>
              <div class="field"><label>المهارات</label><input type="text" id="hr-skills" value="${esc(hr.skills || '')}" /></div>
              <div class="field"><label>ملاحظات الشخصية</label><input type="text" id="hr-pnotes" value="${esc(hr.personalityNotes || '')}" /></div>
              <div class="field"><label>ملاحظة السلوك</label><input type="text" id="hr-behav" value="${esc(hr.behaviorNote || '')}" /></div>
              <div class="field"><label>الأهداف</label><input type="text" id="hr-goals" value="${esc(hr.goals || '')}" /></div>
              <div class="field"><label>الخلل المرغوب تحسينه</label><input type="text" id="hr-imp" value="${esc(hr.desiredImprovement || '')}" /></div>
              <div class="field"><label>الرغبات في الفريق</label><input type="text" id="hr-wish" value="${esc(hr.teamWishes || '')}" /></div>
              <div class="field"><label>ملاحظة الإدارة</label><input type="text" id="hr-note" value="${esc(hr.hrNote || '')}" /></div>
              <div class="field" style="grid-column:span 3;"><label>نصيحة العضو</label><input type="text" id="hr-adv" value="${esc(hr.advice || '')}" /></div>
            </div>
          </details>

          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
            ${u && u.uid !== 'AP-001' && u.uid !== 'AP-002' ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.admin_hr.deleteUser('${esc(u.uid)}')">🗑️ حذف نهائي</button>` : '<div></div>'}
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
              <button type="submit" id="btn-au-save" class="btn btn-gold">💾 حفظ كافة البيانات</button>
            </div>
          </div>
        </form>
      `);
    },
    async saveUserForm(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-au-save');
      if (btn) btn.disabled = true;

      const natGen = document.getElementById('hr-nat').value.split('-').map(s => s.trim());
      const payload = {
        originalUid: document.getElementById('au-orig-uid').value.trim(),
        uid: document.getElementById('au-uid').value.trim(),
        name: document.getElementById('au-name').value.trim(),
        pin: document.getElementById('au-pin').value.trim(),
        email: document.getElementById('au-email').value.trim(),
        phone: document.getElementById('au-phone').value.trim(),
        gov: document.getElementById('au-gov').value.trim(),
        spec: document.getElementById('au-spec').value.trim(),
        mbti: document.getElementById('au-mbti').value.trim(),
        joinDate: document.getElementById('au-join').value,
        department: document.getElementById('au-dept').value,
        role: document.getElementById('au-role').value,
        title: document.getElementById('au-title').value.trim(),
        status: document.getElementById('au-status').value,
        points: Number(document.getElementById('au-pts').value || 0),
        greenWarnings: Number(document.getElementById('au-gw').value || 0),
        yellowWarnings: Number(document.getElementById('au-yw').value || 0),
        redWarnings: Number(document.getElementById('au-rw').value || 0),
        leaderScore: Number(document.getElementById('au-lscore').value || 0),
        isMemberEvaluator: Boolean(document.getElementById('au-mem-ev').checked),
        canEditWorkshopEvals: Boolean(document.getElementById('au-ws-ed').checked),
        hrMeta: {
          probationStatus: document.getElementById('au-prob').value,
          trialWorkshopsCount: Number(document.getElementById('au-trial-ws').value || 0),
          isTrainer: Boolean(document.getElementById('au-is-tr').checked),
          codeOfConductSigned: Boolean(document.getElementById('au-coc').checked),
          birthDate: document.getElementById('hr-birth').value.trim(),
          nationalId: document.getElementById('hr-nid').value.trim(),
          nationality: natGen[0] || '',
          gender: natGen[1] || '',
          job: document.getElementById('hr-job').value.trim(),
          interviewStatus: document.getElementById('hr-intv').value.trim(),
          discipline: document.getElementById('hr-disc').value.trim(),
          trainingField: document.getElementById('hr-field').value.trim(),
          personalityEval: document.getElementById('hr-peval').value.trim(),
          skills: document.getElementById('hr-skills').value.trim(),
          personalityNotes: document.getElementById('hr-pnotes').value.trim(),
          behaviorNote: document.getElementById('hr-behav').value.trim(),
          goals: document.getElementById('hr-goals').value.trim(),
          desiredImprovement: document.getElementById('hr-imp').value.trim(),
          teamWishes: document.getElementById('hr-wish').value.trim(),
          hrNote: document.getElementById('hr-note').value.trim(),
          advice: document.getElementById('hr-adv').value.trim()
        }
      };
      try {
        await api('saveUser', payload);
        PM.closeModal();
        toast('تم حفظ بيانات العضو وملف HR بنجاح ✅', 'ok');
        await PM.syncNow(false);
        PM.navigate('admin_hr');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    },
    async deleteUser(uid) {
      if (!confirm('تحذير: حذف العضو ' + uid + ' نهائياً من الجدول؟')) return;
      try {
        await api('deleteUser', { uid });
        PM.closeModal();
        toast('تم حذف العضو.', 'info');
        await PM.syncNow(false);
        PM.navigate('admin_hr');
      } catch (err) { toast(err.message, 'err'); }
    },

    // -------- 2. تبديل رئيس قسم التقييم وتوقيعه --------
    renderChief() {
      const ch = getChiefMeInfo();
      return `
        <div class="grid-2">
          <div>
            <p class="muted" style="margin-top:0;">رئيس قسم التقييم الحالي الذي يظهر اسمه وتوقيعه في تقارير تقييم الورش الثلاثية:</p>
            <div class="card" style="background:rgba(11,4,22,0.65);">
              <div><b>الاسم:</b> ${esc(ch.name)} <span class="mono gold-text">(${esc(ch.uid)})</span></div>
              <div><b>المسمى:</b> ${esc(ch.title)}</div>
              <div style="margin-top:10px;">${ch.sigUrl ? `<img src="${esc(ch.sigUrl)}" style="max-height:70px;background:#fff;padding:6px 12px;border-radius:8px;" />` : '<span class="badge b-warn">لا يوجد توقيع مسجل</span>'}</div>
            </div>
          </div>
          <form onsubmit="PM.pages.admin_hr.saveChief(event)">
            <div class="field">
              <label>اختيار رئيس قسم التقييم الجديد *</label>
              <select id="ch-uid" required>
                ${state.users.filter(u => u.status === 'ACTIVE' && u.role !== 'TRAINER').map(u =>
                  `<option value="${esc(u.uid)}" ${u.uid === ch.uid ? 'selected' : ''}>${esc(u.name)} (${esc(u.uid)})</option>`
                ).join('')}
              </select>
            </div>
            <div class="field"><label>المسمى الظاهر تحت التوقيع</label><input type="text" id="ch-title" value="${esc(ch.title)}" /></div>
            <div class="field">
              <label>توقيع الرئيس الجديد (ارسم بالماوس/اللمس أو ارفع صورة):</label>
              <div class="sig-pad-wrap" style="margin-bottom:6px;">
                <canvas id="chief-sig-canvas" class="sig-canvas" width="340" height="120"></canvas>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.admin_hr.clearChiefCanvas()">🧹 مسح</button>
                <input type="file" id="ch-sig-file" accept="image/*" style="max-width:240px;padding:6px;" />
              </div>
            </div>
            <button type="submit" id="btn-ch-save" class="btn btn-gold">🔄 اعتماد وتبديل رئيس التقييم</button>
          </form>
        </div>
      `;
    },
    mountChiefCanvas() {
      const c = document.getElementById('chief-sig-canvas');
      if (!c) return;
      chiefCtx = c.getContext('2d');
      chiefCtx.lineWidth = 2.4;
      chiefCtx.lineCap = 'round';
      chiefCtx.lineJoin = 'round';
      chiefCtx.strokeStyle = '#111827';
      chiefDirty = false;
      const pos = (e) => {
        const r = c.getBoundingClientRect();
        return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
      };
      c.onpointerdown = (e) => { e.preventDefault(); c.setPointerCapture(e.pointerId); chiefDrawing = true; chiefDirty = true; const p = pos(e); chiefCtx.beginPath(); chiefCtx.moveTo(p.x, p.y); };
      c.onpointermove = (e) => { if (!chiefDrawing) return; const p = pos(e); chiefCtx.lineTo(p.x, p.y); chiefCtx.stroke(); };
      c.onpointerup = () => { chiefDrawing = false; };
      c.onpointercancel = () => { chiefDrawing = false; };
    },
    clearChiefCanvas() {
      const c = document.getElementById('chief-sig-canvas');
      if (c && chiefCtx) { chiefCtx.clearRect(0, 0, c.width, c.height); chiefDirty = false; }
    },
    saveChief(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-ch-save');
      if (btn) btn.disabled = true;

      const fileInp = document.getElementById('ch-sig-file');
      const canvas = document.getElementById('chief-sig-canvas');

      const sendReq = async (sigDataUrl) => {
        try {
          await api('setChiefEvaluator', {
            uid: document.getElementById('ch-uid').value,
            title: document.getElementById('ch-title').value.trim(),
            signatureDataUrl: sigDataUrl || undefined
          });
          toast('تم تبديل رئيس قسم التقييم وتحديث توقيعه بنجاح ✅', 'ok');
          await PM.syncNow(false);
          PM.navigate('admin_hr');
        } catch (err) {
          toast(err.message, 'err');
        } finally {
          if (btn) btn.disabled = false;
        }
      };

      if (fileInp && fileInp.files[0]) {
        const r = new FileReader();
        r.onload = (ev) => resizeDataUrl(ev.target.result, 380, 150, sendReq);
        r.onerror = () => {
          toast('تعذر قراءة ملف التوقيع.', 'err');
          if (btn) btn.disabled = false;
        };
        r.readAsDataURL(fileInp.files[0]);
      } else if (chiefDirty && canvas) {
        sendReq(canvas.toDataURL('image/png'));
      } else {
        sendReq('');
      }
    },

    // -------- 3. محرر بنك الأسئلة الـ 23 + 4 --------
    renderQuestions() {
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
          <span class="muted">عدّل نص أو ترتيب أي معيار من الـ 23 بنداً أو الأسئلة المفتوحة واحفظ التغييرات.</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.admin_hr.addQuestionRow()">➕ إضافة سؤال</button>
            <button type="button" id="btn-qs-save" class="btn btn-gold btn-sm" onclick="PM.pages.admin_hr.saveQuestions()">💾 حفظ بنك الأسئلة بالسحابة</button>
          </div>
        </div>
        <div class="table-wrap">
          <table><thead><tr><th>الرمز</th><th>المحور</th><th>الترتيب</th><th>نص السؤال</th><th>النوع</th><th>حذف</th></tr></thead>
          <tbody id="qs-editor-tbody">
            ${state.evalQuestions.map((q, i) => {
              const sk = secNorm(q.section);
              return `
                <tr>
                  <td><input type="text" value="${esc(q.id)}" class="q-id" style="width:70px;padding:6px;" dir="ltr" /></td>
                  <td>
                    <select class="q-sec" style="padding:6px;">
                      <option value="SEC1" ${sk === 'SEC1' ? 'selected' : ''}>SEC1 (الورشة)</option>
                      <option value="SEC2" ${sk === 'SEC2' ? 'selected' : ''}>SEC2 (المدرب)</option>
                      <option value="SEC3" ${sk === 'SEC3' ? 'selected' : ''}>SEC3 (التيسير)</option>
                      <option value="OPEN" ${sk === 'OPEN' ? 'selected' : ''}>OPEN (مفتوح)</option>
                    </select>
                  </td>
                  <td><input type="number" value="${q.order || (i + 1)}" class="q-ord" style="width:65px;padding:6px;" /></td>
                  <td><input type="text" value="${esc(q.text)}" class="q-txt" style="min-width:280px;padding:6px;" /></td>
                  <td>
                    <select class="q-typ" style="padding:6px;">
                      <option value="SCALE_5" ${q.type !== 'TEXT' ? 'selected' : ''}>تقييم 1-5</option>
                      <option value="TEXT" ${q.type === 'TEXT' ? 'selected' : ''}>نص مفتوح</option>
                    </select>
                  </td>
                  <td><button type="button" class="btn btn-danger btn-sm" onclick="this.closest('tr').remove()">🗑️</button></td>
                </tr>`;
            }).join('')}
          </tbody>
        </table></div>
      `;
    },
    addQuestionRow() {
      const tb = document.getElementById('qs-editor-tbody');
      if (!tb) return;
      const tr = document.createElement('tr');
      const n = tb.children.length + 1;
      tr.innerHTML = `<td><input type="text" value="Q${n}" class="q-id" style="width:70px;padding:6px;" dir="ltr"/></td>
        <td><select class="q-sec" style="padding:6px;"><option value="SEC1">SEC1</option><option value="SEC2">SEC2</option><option value="SEC3">SEC3</option><option value="OPEN">OPEN</option></select></td>
        <td><input type="number" value="${n}" class="q-ord" style="width:65px;padding:6px;"/></td>
        <td><input type="text" value="" placeholder="نص المعيار الجديد..." class="q-txt" style="min-width:280px;padding:6px;"/></td>
        <td><select class="q-typ" style="padding:6px;"><option value="SCALE_5">تقييم 1-5</option><option value="TEXT">نص مفتوح</option></select></td>
        <td><button type="button" class="btn btn-danger btn-sm" onclick="this.closest('tr').remove()">🗑️</button></td>`;
      tb.appendChild(tr);
    },
    async saveQuestions() {
      const btn = document.getElementById('btn-qs-save');
      if (btn) btn.disabled = true;
      const rows = Array.from(document.querySelectorAll('#qs-editor-tbody tr'));
      const questions = rows.map((tr, i) => {
        const typ = tr.querySelector('.q-typ').value;
        return {
          id: tr.querySelector('.q-id').value.trim() || ('Q' + (i + 1)),
          section: tr.querySelector('.q-sec').value,
          order: Number(tr.querySelector('.q-ord').value || (i + 1)),
          text: tr.querySelector('.q-txt').value.trim(),
          type: typ,
          required: typ !== 'TEXT'
        };
      }).filter(q => q.text);
      try {
        const res = await api('saveEvalQuestions', { questions });
        state.evalQuestions = res.questions;
        toast('تم حفظ بنك الأسئلة (' + questions.length + ' بنداً) ✅', 'ok');
        PM.navigate('admin_hr');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    },

    // -------- 4. المغادرون وبروتوكول الخروج الـ 5 محاور --------
    async loadOffboarding(force) {
      const box = document.getElementById('adm-off-box'); if (!box) return;
      try {
        const res = await loadModule('OFFBOARDING', force);
        offList = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []);
        box.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
            <span class="muted">الأرشيف الرسمي للمنسحبين والمحظورين (عدم إعادة الاستقطاب): <b>${offList.length}</b> سجل</span>
            <button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.admin_hr.openOffboardWizard('')">🚪 تنفيذ بروتوكول إنهاء خدمة عضو</button>
          </div>
          <div class="table-wrap"><table><thead><tr><th>الرمز</th><th>الاسم</th><th>النوع</th><th>السبب</th><th>قائمة سوداء؟</th><th>التاريخ</th><th>إجراءات</th></tr></thead><tbody>
            ${offList.length ? offList.map(o => `<tr>
              <td class="mono">${esc(o.uid)}</td>
              <td><b>${esc(o.name)}</b><br><span class="muted" style="font-size:11px;">${esc(o.department)}</span></td>
              <td>${esc(o.category)}</td>
              <td>${esc(o.reason)}</td>
              <td>${(o.blacklisted === true || String(o.blacklisted).toUpperCase() === 'TRUE') ? '<span class="badge b-err">⛔ محظور نهائياً</span>' : '<span class="badge b-ok">انسحاب عادي</span>'}</td>
              <td>${esc(o.date)}</td>
              <td>
                <div style="display:flex;gap:4px;">
                  <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.admin_hr.viewOffboardArchive('${esc(o.uid)}')">👁️ الملف المؤرشف</button>
                  <button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.admin_hr.delOff('${esc(o.uid)}')">🗑️</button>
                </div>
              </td>
            </tr>`).join('') : '<tr><td colspan="7" style="text-align:center;padding:18px;" class="muted">لا توجد سجلات في أرشيف المغادرين والقائمة السوداء.</td></tr>'}
          </tbody></table></div>`;
      } catch (e) { box.innerHTML = `<div class="badge b-err">${esc(e.message)}</div>`; }
    },
    viewOffboardArchive(uid) {
      const rec = offList.find(o => String(o.uid).toUpperCase() === String(uid).toUpperCase());
      if (!rec) return;
      const exitData = safeJsonParse(rec.exitInterviewJson, {});
      const prof = exitData.archivedProfile || {};
      const hr = prof.hrMeta || {};
      const hist = Array.isArray(prof.history) ? prof.history : [];

      PM.openModal(`
        <h3 class="card-title">🗂️ الملف المؤرشف للعضو: ${esc(rec.name)} (${esc(rec.uid)})</h3>
        <div class="grid-3" style="margin-bottom:12px;">
          <div class="card" style="background:rgba(11,4,22,0.65);padding:10px;">
            <div class="muted" style="font-size:11px;">القسم والمسمى السابق</div>
            <div><b>${esc(rec.department || '—')}</b> • ${esc(prof.title || '—')}</div>
            <div class="muted" style="font-size:11px;margin-top:4px;">تاريخ الانضمام: ${esc(prof.joinDate || '—')}</div>
          </div>
          <div class="card" style="background:rgba(11,4,22,0.65);padding:10px;">
            <div class="muted" style="font-size:11px;">التواصل والمعلومات</div>
            <div dir="ltr" style="font-size:12px;">${esc(rec.email || '—')} | ${esc(rec.phone || '—')}</div>
            <div class="muted" style="font-size:11px;margin-top:4px;">${esc(prof.gov || '—')} • ${esc(prof.spec || '—')}</div>
          </div>
          <div class="card" style="background:rgba(11,4,22,0.65);padding:10px;">
            <div class="muted" style="font-size:11px;">الرصيد والإنذارات عند الخروج</div>
            <div><b>${Number(prof.points || 0)}</b> نقطة • 🟢${prof.greenWarnings || 0} 🟡${prof.yellowWarnings || 0} 🔴${prof.redWarnings || 0}</div>
            <div class="muted" style="font-size:11px;margin-top:4px;">بواسطة: ${esc(rec.actorUid || '—')} (${esc(rec.date || '—')})</div>
          </div>
        </div>
        <div class="card" style="background:rgba(11,4,22,0.65);padding:12px;margin-bottom:12px;">
          <strong style="color:var(--gold-light);">📋 محاور مقابلة الخروج الموثقة:</strong>
          <div style="font-size:13px;margin-top:8px;line-height:1.8;">
            <div><b>• سبب الإنهاء:</b> ${esc(rec.category)} — ${esc(rec.reason)}</div>
            <div><b>• الدافع الحقيقي للمغادرة:</b> ${esc(exitData.motive || '—')}</div>
            <div><b>• تقييم بيئة العمل والقيادة:</b> ${esc(exitData.leadership || '—')}</div>
            <div><b>• كفاءة الأنظمة والأدوات:</b> ${esc(exitData.tools || '—')}</div>
            <div><b>• أبرز مهارة / تقييم الذات:</b> ${esc(exitData.selfEval || '—')}</div>
            <div><b>• التوصية التحسينية للإدارة:</b> ${esc(exitData.recommendation || '—')}</div>
            ${hr.hrNote ? `<div><b>• ملاحظة الإدارة السابقة:</b> ${esc(hr.hrNote)}</div>` : ''}
          </div>
        </div>
        ${hist.length ? `
          <div class="card" style="background:rgba(11,4,22,0.65);padding:12px;margin-bottom:12px;max-height:150px;overflow:auto;">
            <strong style="color:var(--gold-light);">📜 السجل التاريخي للعضو:</strong>
            <ul style="margin:6px 0 0;padding-right:18px;font-size:12px;">
              ${hist.map(h => `<li>${esc(h)}</li>`).join('')}
            </ul>
          </div>` : ''}
        <div style="text-align:left;">
          <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إغلاق</button>
        </div>
      `);
    },
    openOffboardWizard(uid) {
      const activePool = state.users.filter(u => u.role !== 'FOUNDER');
      PM.openModal(`
        <h3 class="card-title">🚪 بروتوكول إنهاء الخدمة ومقابلة الخروج</h3>
        <form onsubmit="PM.pages.admin_hr.submitOffboard(event)">
          <div class="grid-2">
            <div class="field">
              <label>العضو *</label>
              <select id="ob-uid" required>
                <option value="">-- اختر العضو --</option>
                ${activePool.map(u => `<option value="${esc(u.uid)}" ${u.uid === uid ? 'selected' : ''}>${esc(u.name)} (${esc(u.uid)})</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>نوع إنهاء الخدمة *</label>
              <select id="ob-cat">
                <option value="استقالة منظمة (انسحاب طوعي)">1. استقالة منظمة (انسحاب طوعي)</option>
                <option value="إنهاء إداري (انقطاع)">2. إنهاء إداري (انقطاع / عدم التفاعل)</option>
                <option value="فصل تأديبي (طرد نهائي)">3. فصل تأديبي (طرد نهائي — قائمة سوداء)</option>
              </select>
            </div>
          </div>
          <div class="field"><label>السبب الموثق *</label><input type="text" id="ob-reason" required /></div>
          <div class="card" style="background:rgba(11,4,22,0.65);padding:10px;">
            <strong style="color:var(--gold-light);font-size:12.5px;">قائمة إخلاء الطرف:</strong>
            <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12px;margin-top:6px;">
              <label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" checked id="ob-chk" /> <span>سحب صلاحيات القروبات وDrive + استلام العهد + تسوية ساعات نحنُ + تجديد التعهد بالسرية</span></label>
            </div>
          </div>
          <div class="grid-2" style="margin-top:8px;">
            <div class="field"><label>1. الدافع الحقيقي للمغادرة</label><input type="text" id="ob-q1" /></div>
            <div class="field"><label>2. تقييم بيئة العمل والقيادة</label><input type="text" id="ob-q2" /></div>
            <div class="field"><label>3. كفاءة الأنظمة والأدوات</label><input type="text" id="ob-q3" /></div>
            <div class="field"><label>4. أبرز مهارة / تقييم الذات</label><input type="text" id="ob-q4" /></div>
          </div>
          <div class="field"><label>5. التوصية التحسينية للإدارة</label><input type="text" id="ob-q5" /></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" id="btn-ob-go" class="btn btn-danger">تأكيد إنهاء الخدمة والأرشفة</button>
          </div>
        </form>
      `);
    },
    async submitOffboard(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-ob-go');
      if (btn) btn.disabled = true;
      try {
        await api('offboardMember', {
          targetUid: document.getElementById('ob-uid').value,
          category: document.getElementById('ob-cat').value,
          reason: document.getElementById('ob-reason').value.trim(),
          checklistDone: Boolean(document.getElementById('ob-chk').checked),
          exitInterview: {
            motive: document.getElementById('ob-q1').value,
            leadership: document.getElementById('ob-q2').value,
            tools: document.getElementById('ob-q3').value,
            selfEval: document.getElementById('ob-q4').value,
            recommendation: document.getElementById('ob-q5').value
          }
        });
        PM.closeModal();
        toast('تم تنفيذ بروتوكول إنهاء الخدمة وترحيل السجل بنجاح ✅', 'ok');
        await PM.syncNow(false);
        admTab = 'offboarding';
        PM.navigate('admin_hr');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    },
    async delOff(uid) {
      if (!confirm('حذف السجل من القائمة السوداء / المغادرين؟')) return;
      try {
        await api('deleteOffboardingRecord', { uid });
        toast('تم حذف السجل.', 'info');
        this.loadOffboarding(true);
      } catch (err) { toast(err.message, 'err'); }
    },

    // -------- 5. الإعدادات والصيانة والنسخ الاحتياطي --------
    renderSettings() {
      const s = state.settings || {};
      return `
        <form onsubmit="PM.pages.admin_hr.saveSettings(event)">
          <div class="grid-3">
            <div class="field"><label>اسم المبادرة</label><input type="text" id="st-org" value="${esc(s.ORG_NAME || 'مبادرة PARAMIND')}" /></div>
            <div class="field"><label>الشعار (Slogan)</label><input type="text" id="st-slg" value="${esc(s.ORG_SLOGAN || '')}" /></div>
            <div class="field"><label>أيام الحجز المسبق للورش</label><input type="number" id="st-days" value="${esc(s.BOOKING_MIN_DAYS || '14')}" /></div>
            <div class="field"><label>نموذج Gemini AI</label><input type="text" id="st-gem" dir="ltr" value="${esc(s.GEMINI_MODEL || 'gemini-2.5-flash')}" /></div>
            <div class="field"><label>رقم قالب شهادة Google Slides (اختياري)</label><input type="text" id="st-slide" dir="ltr" value="${esc(s.CERT_TEMPLATE_SLIDE_ID || '')}" /></div>
            <div class="field"><label>آخر تسلسل رقم وظيفي (AP-XX)</label><input type="number" id="st-uidnum" value="${esc(s.LAST_UID_NUM || '65')}" /></div>
          </div>
          <button type="submit" id="btn-st-save" class="btn btn-gold">💾 حفظ إعدادات النظام</button>
        </form>
        <hr style="border-color:var(--border-soft);margin:18px 0;">
        <h4 style="margin:0 0 10px;color:var(--gold-light);">🛠️ أدوات الصيانة والمزامنة الفورية مع Google Sheets & Drive</h4>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-emerald" onclick="PM.pages.admin_hr.runMaintenance('runBackupNow','تم أخذ نسخة احتياطية كاملة في Drive ✅', this)">💾 أخذ نسخة احتياطية الآن في Drive</button>
          <button type="button" class="btn btn-outline" onclick="PM.pages.admin_hr.runMaintenance('rebuildUsersNow','تم تفريغ الكاش وقراءة أحدث تعديلات Google Sheet بنجاح ✅', this)">🧹 تفريغ الكاش ومزامنة التعديلات اليدوية بالشيت</button>
          <button type="button" class="btn btn-outline" onclick="PM.pages.admin_hr.runMaintenance('setupAutomationTriggers','تم تحديث تفعيل المؤقتات التلقائية بنجاح ✅', this)">⏰ إعادة ضبط المؤقتات اليومية والأسبوعية</button>
        </div>
      `;
    },
    async saveSettings(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-st-save');
      if (btn) btn.disabled = true;
      try {
        await api('updateSettings', {
          ORG_NAME: document.getElementById('st-org').value.trim(),
          ORG_SLOGAN: document.getElementById('st-slg').value.trim(),
          BOOKING_MIN_DAYS: document.getElementById('st-days').value.trim(),
          GEMINI_MODEL: document.getElementById('st-gem').value.trim(),
          CERT_TEMPLATE_SLIDE_ID: document.getElementById('st-slide').value.trim(),
          LAST_UID_NUM: document.getElementById('st-uidnum').value.trim()
        });
        toast('تم حفظ الإعدادات بنجاح ✅', 'ok');
        await PM.syncNow(false);
        PM.navigate('admin_hr');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    },
    async runMaintenance(action, okMsg, btnEl) {
      if (btnEl) btnEl.disabled = true;
      try {
        await api(action, {});
        toast(okMsg, 'ok');
        await PM.syncNow(false);
        PM.navigate('admin_hr');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        if (btnEl) btnEl.disabled = false;
      }
    }
  });
})();