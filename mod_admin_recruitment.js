// ============================================================================
// PARAMIND OS v5.0.0 — mod_admin_recruitment.js
// المهمة: الاستقطاب والمقابلات (HR) + غرفة تحكم الإدارة (الكوادر، المغادرين، التدقيق، الصحة)
// ============================================================================

(function () {
  const { esc, toast, api, state, flags } = window.PM;

  // ---------------- 1. الاستقطاب والمقابلات ----------------
  let recData = null;

  PM.registerPage('recruitment', {
    title: 'الاستقطاب والمقابلات',
    icon: '🧲',
    render() {
      if (!recData) return '<div class="card" style="text-align:center;padding:30px;"><span class="spinner"></span></div>';
      const st = recData.stats || {};
      const camps = recData.campaigns || [];
      const apps = recData.applicants || [];
      return `
        <div class="grid-4" style="margin-bottom:14px;">
          <div class="kpi-box"><div><div class="kpi-lbl">الحملات المفتوحة</div><div class="kpi-num">${st.openCampaigns || 0}</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">إجمالي المتقدمين</div><div class="kpi-num">${st.totalApplicants || 0}</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">مقبولون بانتظار الترحيل</div><div class="kpi-num" style="color:#6ee7b7;">${st.acceptedCount || 0}</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">تم ترحيلهم للكوادر</div><div class="kpi-num gold-text">${st.onboardedCount || 0}</div></div></div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">📣 حملات الاستقطاب (${camps.length})</h3><button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.recruitment.openCampModal()">➕ حملة جديدة</button></div>
          <div class="table-wrap"><table><thead><tr><th>الحملة</th><th>التاريخ</th><th>الحالة</th><th>الرابط</th></tr></thead><tbody>
            ${camps.map(c => `<tr><td><b>${esc(c.title)}</b></td><td dir="ltr">${esc(c.startDate)}</td><td><span class="badge b-info">${esc(c.status)}</span></td><td>${c.formUrl ? `<a href="${esc(c.formUrl)}" target="_blank" class="gold-text">فتح</a>` : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted" style="text-align:center;">لا توجد حملات.</td></tr>'}
          </tbody></table></div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">👥 مسار المتقدمين والمقابلات (${apps.length})</h3><button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.recruitment.openAppModal()">➕ تسجيل متقدم</button></div>
          <div class="table-wrap"><table><thead><tr><th>المتقدم</th><th>القسم المطلوب</th><th>المقابلة والدرجة</th><th>المرحلة</th><th>إجراءات</th></tr></thead><tbody>
            ${apps.map(a => `
              <tr>
                <td><b>${esc(a.fullName)}</b><br><span class="muted" dir="ltr" style="font-size:11px;">${esc(a.phone)} • ${esc(a.email)}</span>
                  ${a.blacklistWarning ? `<div class="badge b-err" style="margin-top:3px;">⛔ تحذير سجل سابق: ${esc(a.blacklistWarning.reason)}</div>` : ''}
                </td>
                <td>${esc(a.preferredDept)}</td>
                <td>${esc(a.interviewDate || '—')} ${a.interviewScore ? `(${a.interviewScore}/100)` : ''}</td>
                <td><span class="badge b-gold">${esc(a.stage)}</span></td>
                <td>
                  <div style="display:flex;gap:4px;">
                    ${a.stage !== 'ONBOARDED' && a.stage !== 'REJECTED' ? `<button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.recruitment.convertMember('${esc(a.appId)}')">🚀 ترحيل لعضو</button>` : ''}
                    ${a.stage !== 'ONBOARDED' ? `<button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.recruitment.updStage('${esc(a.appId)}')">تحديث المرحلة</button>` : ''}
                  </div>
                </td>
              </tr>`).join('') || '<tr><td colspan="5" class="muted" style="text-align:center;">لا يوجد متقدمون.</td></tr>'}
          </tbody></table></div>
        </div>`;
    },
    async onMount() { await this.loadData(); },
    async loadData() {
      try { recData = await api('getRecruitmentWorkspace', {}); if (state.activeTab === 'recruitment') document.getElementById('page-container').innerHTML = this.render(); }
      catch (e) { toast(e.message, 'err'); }
    },
    openCampModal() {
      const t = prompt('عنوان حملة الاستقطاب:'); if (!t) return;
      const u = prompt('رابط نموذج التسجيل (اختياري):') || '';
      api('saveRecruitmentCampaign', { title: t, nahnoUrl: u }).then(() => { toast('تم فتح الحملة ✅', 'ok'); this.loadData(); }).catch(e => toast(e.message, 'err'));
    },
    openAppModal() {
      const depts = state.constants.departments || [];
      PM.openModal(`
        <h3 class="card-title">➕ تسجيل متقدم جديد</h3>
        <form onsubmit="PM.pages.recruitment.saveApp(event)">
          <div class="grid-2">
            <div class="field"><label>الاسم الكامل *</label><input type="text" id="ap-n" required /></div>
            <div class="field"><label>الهاتف</label><input type="text" id="ap-p" dir="ltr" /></div>
            <div class="field"><label>البريد</label><input type="email" id="ap-e" dir="ltr" /></div>
            <div class="field"><label>القسم المطلوب</label><select id="ap-d">${depts.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select></div>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button><button type="submit" class="btn btn-gold">💾 حفظ</button></div>
        </form>
      `);
    },
    async saveApp(e) {
      e.preventDefault();
      try {
        await api('saveApplicantPipeline', { fullName: document.getElementById('ap-n').value.trim(), phone: document.getElementById('ap-p').value.trim(), email: document.getElementById('ap-e').value.trim(), preferredDept: document.getElementById('ap-d').value });
        PM.closeModal(); toast('تم حفظ ملف المتقدم ✅', 'ok'); this.loadData();
      } catch (err) { toast(err.message, 'err'); }
    },
    async updStage(appId) {
      const stage = prompt('المرحلة (NEW / INTERVIEW_SCHEDULED / INTERVIEWED / ACCEPTED / REJECTED):', 'ACCEPTED'); if (!stage) return;
      const sc = Number(prompt('درجة المقابلة (0-100):', '85') || 0);
      try { await api('saveApplicantPipeline', { appId, stage, interviewScore: sc }); this.loadData(); } catch (e) { toast(e.message, 'err'); }
    },
    async convertMember(appId) {
      if (!confirm('ترحيل المتقدم المقبول إلى سجل الكوادر الرسمي ومنحه رقم AP-ID؟')) return;
      try {
        const res = await api('convertApplicantToMember', { appId });
        toast('تم الترحيل برقم: ' + res.user.empCode + ' (الرمز الأولي: ' + res.initialPassword + ') ✅', 'ok');
        this.loadData();
      } catch (e) { toast(e.message, 'err'); }
    }
  });

  // ---------------- 2. غرفة تحكم الإدارة والـ HR ----------------
  let admTab = 'cadre'; // 'cadre' | 'offboarding' | 'sigs_qs' | 'audit_health'
  let cadreList = [];
  let cadreFilter = { department: 'ALL', sortBy: 'empCode', searchQuery: '' };
  let offRecords = [];
  let sigsList = [];
  let qsList = [];
  let healthData = null;
  let auditLogs = [];
  let deletedList = [];

  PM.registerPage('admin_hr', {
    title: 'غرفة الإدارة والـ HR',
    icon: '⚙️',
    render() {
      const isF = flags().isFounder;
      if (!isF && admTab !== 'cadre') admTab = 'cadre';
      return `
        <div class="card">
          <div class="card-header">
            <div><h2 class="card-title">⚙️ غرفة تحكم الإدارة والموارد البشرية</h2><div class="muted">إدارة الكوادر، التصنيف والتنقيح، الرسائل الخاصة، المغادرين، التدقيق، وصحة النظام.</div></div>
          </div>
          <div class="tabs-bar">
            <button type="button" class="tab-btn ${admTab === 'cadre' ? 'active' : ''}" onclick="PM.pages.admin_hr.setTab('cadre')">👥 الكوادر وملفات HR (${cadreList.length})</button>
            ${isF ? `
              <button type="button" class="tab-btn ${admTab === 'offboarding' ? 'active' : ''}" onclick="PM.pages.admin_hr.setTab('offboarding')">🚫 المغادرون والعودة</button>
              <button type="button" class="tab-btn ${admTab === 'sigs_qs' ? 'active' : ''}" onclick="PM.pages.admin_hr.setTab('sigs_qs')">✒️ التواقيع وبنك الأسئلة</button>
              <button type="button" class="tab-btn ${admTab === 'audit_health' ? 'active' : ''}" onclick="PM.pages.admin_hr.setTab('audit_health')">🛡️ التدقيق، الصحة والإعدادات</button>
            ` : ''}
          </div>
          <div id="adm-body">${this.renderBody()}</div>
        </div>`;
    },
    async onMount() { await this.loadTab(); },
    setTab(t) { admTab = t; PM.navigate('admin_hr'); },
    async loadTab() {
      try {
        if (admTab === 'cadre') { const r = await api('getCadreDirectory', cadreFilter); cadreList = r.members || []; }
        else if (admTab === 'offboarding') { const r = await api('getOffboardingArchive', {}); offRecords = r.records || []; }
        else if (admTab === 'sigs_qs') {
          const [sr, qr] = await Promise.all([api('getAllSignatures', {}), api('getWorkshopEvalQuestions', {})]);
          sigsList = sr.signatures || []; qsList = qr.questions || [];
        } else if (admTab === 'audit_health') {
          const [hl, au, dl] = await Promise.all([
            api('getSystemHealth', {}),
            api('getModuleData', { module: 'AUDIT_LOG' }),
            api('getDeletedArchive', {})
          ]);
          healthData = hl; auditLogs = au.logs || []; deletedList = dl.items || [];
        }
        const b = document.getElementById('adm-body'); if (b) b.innerHTML = this.renderBody();
      } catch (e) { toast(e.message, 'err'); }
    },
    renderBody() {
      if (admTab === 'cadre') return this.renderCadre();
      if (admTab === 'offboarding') return this.renderOffboarding();
      if (admTab === 'sigs_qs') return this.renderSigsQs();
      return this.renderAuditHealth();
    },

    renderCadre() {
      const isF = flags().isFounder;
      const depts = state.constants.departments || [];
      return `
        <div class="grid-4" style="margin-bottom:12px;">
          <input type="text" placeholder="🔍 بحث بالاسم / الرقم / الهاتف..." value="${esc(cadreFilter.searchQuery)}" onchange="PM.pages.admin_hr.updCadreF('searchQuery',this.value)" />
          ${isF ? `<select onchange="PM.pages.admin_hr.updCadreF('department',this.value)"><option value="ALL">كل الأقسام</option>${depts.map(d => `<option value="${esc(d)}" ${cadreFilter.department === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>` : '<div></div>'}
          <select onchange="PM.pages.admin_hr.updCadreF('sortBy',this.value)">
            <option value="empCode" ${cadreFilter.sortBy === 'empCode' ? 'selected' : ''}>الترتيب: الرقم الوظيفي</option>
            <option value="points_desc" ${cadreFilter.sortBy === 'points_desc' ? 'selected' : ''}>الأعلى نقاطاً</option>
            <option value="warnings_desc" ${cadreFilter.sortBy === 'warnings_desc' ? 'selected' : ''}>الأكثر تنبيهات</option>
            <option value="hours_desc" ${cadreFilter.sortBy === 'hours_desc' ? 'selected' : ''}>الأكثر ساعات</option>
          </select>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.admin_hr.cleanseAudit()">🧹 التصنيف والتنقيح</button>
            ${isF ? `<button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.admin_hr.openMemberModal('')">➕ عضو جديد</button>` : ''}
          </div>
        </div>

        <div class="grid-2">
          ${cadreList.map(u => `
            <div class="card" style="background:rgba(11,4,22,0.62);margin:0;padding:18px;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
                <div>
                  <span class="mono gold-text" style="font-weight:900;font-size:14.5px;">${esc(u.empCode)}</span>
                  <b style="font-size:16px;margin-right:6px;">${esc(u.fullName)}</b>
                  <div class="muted" style="margin-top:3px;font-size:13px;">${esc(u.department)} • ${esc(u.subRole || u.role)}</div>
                </div>
                <span class="badge ${u.status === 'ACTIVE' ? 'b-ok' : (u.status === 'ON_LEAVE' ? 'b-warn' : 'b-err')}">${esc(u.status)}</span>
              </div>
              <div style="margin:12px 0;font-size:13.5px;line-height:1.9;">
                <div>📧 <span dir="ltr">${esc(u.email || '—')}</span> | 📱 <span dir="ltr">${esc(u.phone || '—')}</span></div>
                <div>📍 ${esc(u.gov || '—')} • 🎓 ${esc(u.spec || '—')} • 🧩 ${esc(u.mbti || '—')}</div>
                <div>💎 النقاط: <b>${u.points}</b> | 🟢${u.greenWarnings} 🟡${u.yellowWarnings} 🔴${u.redWarnings} | ⏱️ الساعات: <b>${u.totalHours || 0}</b></div>
                ${u.formerExitBadge ? `<div class="badge b-warn" style="margin-top:4px;white-space:normal;">⚠️ ${esc(u.formerExitBadge)}</div>` : ''}
              </div>
              ${isF ? `
                <div style="display:flex;gap:6px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border-soft);">
                  <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.admin_hr.openSecretHr('${esc(u.uid)}')">🔒 ملف HR الكامل</button>
                  <button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.admin_hr.openMemberModal('${esc(u.uid)}')">✏️ تعديل</button>
                  <button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.admin_hr.openPrivateMsg('${esc(u.uid)}','${esc(u.fullName)}')">💌 رسالة خاصة</button>
                  ${u.role !== 'FOUNDER' ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.admin_hr.openOffboardModal('${esc(u.uid)}','${esc(u.fullName)}')">🚪 خروج</button>` : ''}
                </div>
              ` : ''}
            </div>`).join('')}
        </div>`;
    },
    updCadreF(k, v) { cadreFilter[k] = v; this.loadTab(); },
    cleanseAudit() {
      const missing = cadreList.filter(u => !u.email || !u.phone || (u.onboarding && !u.onboarding.codeOfConduct)).length;
      cadreFilter.sortBy = 'warnings_desc';
      toast(`تم الفرز والتنقيح: ${missing} عضواً لديهم نقص بيانات أو ميثاق سلوك.`, 'info');
      this.loadTab();
    },
    async openSecretHr(uid) {
      try {
        const res = await api('getMemberSecretHr', { targetUid: uid });
        const hr = res.hrMeta || {};
        PM.openModal(`
          <h3 class="card-title">🔒 ملف الموارد البشرية السري: ${esc(res.fullName)} (${esc(res.empCode)})</h3>
          <div style="font-size:14px;line-height:2;margin:12px 0;background:rgba(11,4,22,0.75);padding:16px;border-radius:12px;">
            <div><b>تاريخ الميلاد:</b> ${esc(hr.birthDate || '—')} | <b>الرقم الوطني:</b> <span class="mono">${esc(hr.nationalId || '—')}</span></div>
            <div><b>الجنسية/الجنس:</b> ${esc(hr.nationality || '—')} (${esc(hr.gender || '—')}) | <b>الوظيفة:</b> ${esc(hr.job || '—')}</div>
            <div><b>الانضباط:</b> ${esc(hr.discipline || '—')} | <b>تقييم الشخصية:</b> ${esc(hr.personalityEval || '—')}</div>
            <div><b>المهارات:</b> ${esc(hr.skills || '—')}</div>
            <div><b>الأهداف:</b> ${esc(hr.goals || '—')}</div>
            <div><b>ما يتمنى تحسينه:</b> ${esc(hr.desiredImprovement || '—')}</div>
            <div><b>رغباته في الفريق:</b> ${esc(hr.teamWishes || '—')}</div>
            <div><b>ملاحظة HR:</b> ${esc(hr.hrNote || '—')}</div>
            <div><b>نصيحة العضو:</b> ${esc(hr.advice || '—')}</div>
          </div>
          <div style="text-align:left;"><button type="button" class="btn btn-gold btn-sm" onclick="PM.closeModal()">إغلاق</button></div>
        `);
      } catch (e) { toast(e.message, 'err'); }
    },
    openMemberModal(uid) {
      const u = uid ? cadreList.find(x => x.uid === uid) : null;
      const depts = [state.constants.foundersDept || 'المؤسسون'].concat(state.constants.departments || []);
      PM.openModal(`
        <h3 class="card-title">${u ? '✏️ تعديل العضو: ' + esc(u.fullName) : '➕ إضافة عضو جديد'}</h3>
        <form onsubmit="PM.pages.admin_hr.saveMember(event)">
          <input type="hidden" id="cm-uid" value="${esc(u ? u.uid : '')}" />
          <div class="grid-3">
            <div class="field"><label>الرقم الوظيفي</label><input type="text" id="cm-code" dir="ltr" value="${esc(u ? u.empCode : '')}" placeholder="تلقائي إن تُرك فارغاً" /></div>
            <div class="field"><label>الاسم الكامل *</label><input type="text" id="cm-name" required value="${esc(u ? u.fullName : '')}" /></div>
            <div class="field"><label>البريد</label><input type="email" id="cm-email" dir="ltr" value="${esc(u ? u.email : '')}" /></div>
            <div class="field"><label>الهاتف</label><input type="text" id="cm-phone" dir="ltr" value="${esc(u ? u.phone : '')}" /></div>
            <div class="field"><label>القسم</label><select id="cm-dept">${depts.map(d => `<option value="${esc(d)}" ${u && u.department === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></div>
            <div class="field"><label>الرتبة</label><select id="cm-role">${['MEMBER', 'LEADER', 'ME_EVALUATOR', 'ME_LEADER', 'TRAINER', 'VOLUNTEER', 'FOUNDER'].map(r => `<option value="${r}" ${u && u.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
            <div class="field"><label>المسمى</label><input type="text" id="cm-sub" value="${esc(u ? u.subRole : 'عضو في القسم')}" /></div>
            <div class="field"><label>الحالة</label><select id="cm-st">${['ACTIVE', 'ON_LEAVE', 'FROZEN'].map(s => `<option value="${s}" ${u && u.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="field"><label>كلمة مرور/PIN جديدة (اختياري)</label><input type="text" id="cm-pin" dir="ltr" placeholder="اتركها فارغة دون تغيير" /></div>
          </div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin:8px 0 12px;">
            <label style="display:flex;align-items:center;gap:5px;"><input type="checkbox" id="cm-tr" ${u && u.isTrainer ? 'checked' : ''} /> <span>مدرب</span></label>
            <label style="display:flex;align-items:center;gap:5px;"><input type="checkbox" id="cm-me" ${u && u.isMemberEvaluator ? 'checked' : ''} /> <span>مقيّم أعضاء</span></label>
            <label style="display:flex;align-items:center;gap:5px;"><input type="checkbox" id="cm-we" ${u && u.canEditWorkshopEvals ? 'checked' : ''} /> <span>تعديل تقييمات الورش</span></label>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button><button type="submit" class="btn btn-gold">💾 حفظ</button></div>
        </form>
      `);
    },
    async saveMember(e) {
      e.preventDefault();
      try {
        await api('saveMemberAdmin', {
          uid: document.getElementById('cm-uid').value.trim(),
          empCode: document.getElementById('cm-code').value.trim(),
          fullName: document.getElementById('cm-name').value.trim(),
          email: document.getElementById('cm-email').value.trim(),
          phone: document.getElementById('cm-phone').value.trim(),
          department: document.getElementById('cm-dept').value,
          role: document.getElementById('cm-role').value,
          subRole: document.getElementById('cm-sub').value.trim(),
          status: document.getElementById('cm-st').value,
          newPassword: document.getElementById('cm-pin').value.trim(),
          isTrainer: Boolean(document.getElementById('cm-tr').checked),
          isMemberEvaluator: Boolean(document.getElementById('cm-me').checked),
          canEditWorkshopEvals: Boolean(document.getElementById('cm-we').checked)
        });
        PM.closeModal(); toast('تم حفظ بيانات العضو ✅', 'ok'); this.loadTab();
      } catch (err) { toast(err.message, 'err'); }
    },
    openPrivateMsg(uid, fullName) {
      PM.openModal(`
        <h3 class="card-title">💌 إرسال رسالة خاصة من الإدارة إلى: ${esc(fullName)}</h3>
        <form onsubmit="PM.pages.admin_hr.sendPrivMsg(event,'${esc(uid)}')">
          <div class="grid-2">
            <div class="field"><label>التصنيف</label><select id="pm-cat"><option value="تشجيع">🌟 تشجيع</option><option value="شكر">💛 كلمة شكر</option><option value="عتاب">⚠️ عتاب وتنبيه ودي</option><option value="توجيه">📌 توجيه إداري</option></select></div>
            <div class="field"><label>باسم كاتب الرسالة</label><input type="text" id="pm-sender" value="${esc(state.currentUser.fullName)}" /></div>
          </div>
          <div class="field"><label>عنوان الرسالة *</label><input type="text" id="pm-title" required /></div>
          <div class="field"><label>المحتوى *</label><textarea id="pm-body" required rows="3"></textarea></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button><button type="submit" class="btn btn-gold">🚀 تثبيت على شاشته الرئيسية</button></div>
        </form>
      `);
    },
    async sendPrivMsg(e, uid) {
      e.preventDefault();
      try {
        await api('sendAdminMessage', { targetUid: uid, msgCategory: document.getElementById('pm-cat').value, senderName: document.getElementById('pm-sender').value.trim(), title: document.getElementById('pm-title').value.trim(), body: document.getElementById('pm-body').value.trim() });
        PM.closeModal(); toast('تم إرسال الرسالة وتثبيتها على شاشة العضو ✅', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    },
    openOffboardModal(uid, fullName) {
      PM.openModal(`
        <h3 class="card-title">🚪 إنهاء خدمة العضو: ${esc(fullName)}</h3>
        <form onsubmit="PM.pages.admin_hr.submitOffboard(event,'${esc(uid)}')">
          <div class="field"><label>نوع الإنهاء</label><select id="ob-t"><option value="استقالة منظمة (انسحاب طوعي)">استقالة منظمة (انسحاب طوعي)</option><option value="إنهاء إداري (انقطاع)">إنهاء إداري (انقطاع)</option><option value="فصل تأديبي (طرد نهائي)">فصل تأديبي (طرد نهائي — قائمة سوداء)</option></select></div>
          <div class="field"><label>السبب الموثق *</label><input type="text" id="ob-r" required /></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button><button type="submit" class="btn btn-danger">تأكيد والأرشفة</button></div>
        </form>
      `);
    },
    async submitOffboard(e, uid) {
      e.preventDefault();
      try { await api('offboardMember', { targetUid: uid, exitType: document.getElementById('ob-t').value, reason: document.getElementById('ob-r').value.trim() }); PM.closeModal(); toast('تم الترحيل لسجل المغادرين.', 'ok'); this.loadTab(); }
      catch (err) { toast(err.message, 'err'); }
    },

    renderOffboarding() {
      return `
        <div class="table-wrap"><table><thead><tr><th>الرمز</th><th>الاسم والقسم</th><th>النوع</th><th>السبب</th><th>قائمة سوداء؟</th><th>إجراءات</th></tr></thead><tbody>
          ${offRecords.map((o, i) => `
            <tr>
              <td class="mono">${esc(o.uid)}</td>
              <td><b>${esc(o.fullName)}</b><br><span class="muted" style="font-size:11px;">${esc(o.department)} • ${esc(o.exitDate)}</span></td>
              <td>${esc(o.exitType)}</td><td>${esc(o.reason)}</td>
              <td>${o.blacklisted ? '<span class="badge b-err">⛔ قائمة سوداء</span>' : '<span class="badge b-ok">انسحاب عادي</span>'}</td>
              <td>${o.currentStatus === 'OFFBOARDED' ? `<button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.admin_hr.openRestore(${i})">🔄 استعادة للمبادرة</button>` : `<span class="badge b-info">مُستعاد مسبقاً</span>`}</td>
            </tr>`).join('') || '<tr><td colspan="6" class="muted" style="text-align:center;">السجل فارغ.</td></tr>'}
        </tbody></table></div>`;
    },
    openRestore(idx) {
      const o = offRecords[idx]; if (!o) return;
      PM.openModal(`
        <h3 class="card-title">🔄 استعادة العضو: ${esc(o.fullName)} (${esc(o.uid)})</h3>
        <p class="muted">ستُثبّت شارة دائمة على ملفه بأنه: <b>${o.blacklisted ? 'مطرود سابقاً' : 'منسحب سابقاً'} — ${esc(o.reason)}</b></p>
        <form onsubmit="PM.pages.admin_hr.submitRestore(event,'${esc(o.uid)}')">
          <div class="grid-2">
            <div class="field"><label>البريد الإلكتروني</label><input type="email" id="rs-em" dir="ltr" value="${esc(o.email || '')}" /></div>
            <div class="field"><label>الهاتف</label><input type="text" id="rs-ph" dir="ltr" value="${esc(o.phone || '')}" /></div>
            <div class="field"><label>القسم</label><input type="text" id="rs-dp" value="${esc(o.department || '')}" /></div>
            <div class="field"><label>المسمى</label><input type="text" id="rs-sr" value="عضو عائد في القسم" /></div>
          </div>
          ${o.blacklisted ? `<label style="display:flex;align-items:center;gap:6px;margin-bottom:10px;color:#fca5a5;"><input type="checkbox" id="rs-ovr" required /> <span>تأكيد قرار المؤسس بتجاوز القائمة السوداء استثنائياً</span></label>` : ''}
          <div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button><button type="submit" class="btn btn-emerald">✓ استعادة وتفعيل العضوية</button></div>
        </form>
      `);
    },
    async submitRestore(e, uid) {
      e.preventDefault();
      try {
        const res = await api('restoreOffboardedMember', {
          uid, email: document.getElementById('rs-em').value.trim(), phone: document.getElementById('rs-ph').value.trim(),
          department: document.getElementById('rs-dp').value.trim(), subRole: document.getElementById('rs-sr').value.trim(),
          forceOverrideBlacklist: Boolean(document.getElementById('rs-ovr')?.checked)
        });
        PM.closeModal(); toast('تمت استعادة العضو بالشارة الدائمة: ' + res.permanentBadge + ' ✅', 'ok'); this.loadTab();
      } catch (err) { toast(err.message, 'err'); }
    },

    renderSigsQs() {
      const chUid = state.settings.CHIEF_ME_UID || 'AP-006';
      return `
        <div class="grid-2" style="margin-bottom:14px;">
          <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <h3 class="card-title" style="margin-bottom:8px;">✒️ اعتماد التواقيع (${sigsList.length})</h3>
            <div style="max-height:260px;overflow-y:auto;">
              ${sigsList.map(s => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px;border-bottom:1px solid var(--border-soft);">
                  <div><b>${esc(s.fullName)}</b> <span class="muted">(${esc(s.uid)})</span><br><img src="${s.signatureBase64}" style="max-height:40px;background:#fff;padding:2px 6px;border-radius:6px;margin-top:4px;" /></div>
                  <button type="button" class="btn btn-sm ${s.isApproved === true || String(s.isApproved).toUpperCase() === 'TRUE' ? 'btn-emerald' : 'btn-gold'}" onclick="PM.pages.admin_hr.toggleSig('${esc(s.uid)}',${!(s.isApproved === true || String(s.isApproved).toUpperCase() === 'TRUE')})">
                    ${s.isApproved === true || String(s.isApproved).toUpperCase() === 'TRUE' ? '✓ معتمد' : 'اعتماد'}
                  </button>
                </div>`).join('')}
            </div>
          </div>
          <form onsubmit="PM.pages.admin_hr.saveChief(event)" class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <h3 class="card-title" style="margin-bottom:8px;">🔄 تعيين رئيس قسم التقييم (للتقارير الثلاثية)</h3>
            <div class="field"><label>الرئيس المعتمد</label><select id="ch-uid">${state.lightUsers.map(u => `<option value="${esc(u.uid)}" ${u.uid === chUid ? 'selected' : ''}>${esc(u.fullName)} (${esc(u.uid)})</option>`).join('')}</select></div>
            <div class="field"><label>المسمى</label><input type="text" id="ch-title" value="${esc(state.settings.CHIEF_ME_TITLE || 'مسؤول قسم التقييم والمتابعة')}" /></div>
            <button type="submit" class="btn btn-gold">💾 تحديث رئيس التقييم</button>
          </form>
        </div>
        <div class="card-header"><h3 class="card-title">📝 بنك أسئلة الورش (${qsList.length})</h3><button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.admin_hr.addQModal()">➕ سؤال جديد</button></div>
        <div class="table-wrap"><table><thead><tr><th>الرمز</th><th>المحور</th><th>النص</th><th>حذف</th></tr></thead><tbody>
          ${qsList.map(q => `<tr><td class="mono">${esc(q.qId)}</td><td>${esc(q.track)}</td><td>${esc(q.questionText)}</td><td><button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.admin_hr.delQ('${esc(q.qId)}')">🗑️</button></td></tr>`).join('')}
        </tbody></table></div>`;
    },
    async toggleSig(uid, val) { await api('approveSignatureAdmin', { targetUid: uid, isApproved: val }); this.loadTab(); },
    async saveChief(e) { e.preventDefault(); await api('setChiefEvaluator', { uid: document.getElementById('ch-uid').value, title: document.getElementById('ch-title').value.trim() }); toast('تم تحديث رئيس التقييم ✅', 'ok'); PM.syncNow(false); },
    addQModal() {
      const txt = prompt('نص السؤال الجديد:'); if (!txt) return;
      const tr = prompt('المحور (WS_SEC1 / WS_SEC2 / WS_SEC3 / WS_OPEN / ME / LEADER / LEADER_MONTHLY):', 'WS_SEC1') || 'WS_SEC1';
      api('saveEvalQuestion', { questionText: txt, track: tr, qType: tr === 'WS_OPEN' ? 'TEXT' : 'SCALE_5' }).then(() => this.loadTab()).catch(e => toast(e.message, 'err'));
    },
    async delQ(qId) { if (!confirm('حذف السؤال ' + qId + '؟')) return; await api('saveEvalQuestion', { qId, deleteQuestion: true }); this.loadTab(); },

    renderAuditHealth() {
      const h = healthData || {};
      const st = state.settings || {};
      return `
        <div class="grid-4" style="margin-bottom:12px;">
          <div class="kpi-box"><div><div class="kpi-lbl">حالة الخادم والسرعة</div><div class="kpi-num" style="font-size:18px;">${esc(h.serverStatusAr || '—')} (${h.serverLatencyMs || 0}ms)</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">الأوراق / السجلات</div><div class="kpi-num">${h.totalSheets || 29} / ${h.totalRecords || 0}</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">حجم قاعدة البيانات</div><div class="kpi-num">${h.totalSizeKB || 0} KB</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">حصة البريد المتبقية</div><div class="kpi-num">${h.remainingMailQuotaToday || 0}</div></div></div>
        </div>
        <form onsubmit="PM.pages.admin_hr.saveSettings(event)" class="card" style="background:rgba(11,4,22,0.55);margin-bottom:12px;">
          <h3 class="card-title" style="margin-bottom:8px;">⚙️ إعدادات النظام الأساسية</h3>
          <div class="grid-4">
            <div class="field"><label>اسم المبادرة</label><input type="text" id="st-org" value="${esc(st.ORG_NAME || 'مبادرة PARAMIND')}" /></div>
            <div class="field"><label>الحد الأدنى للحجز (يوم)</label><input type="number" id="st-days" value="${esc(st.BOOKING_MIN_DAYS || '14')}" /></div>
            <div class="field"><label>نموذج Gemini</label><input type="text" id="st-gem" dir="ltr" value="${esc(st.GEMINI_MODEL || 'gemini-2.5-flash')}" /></div>
            <div class="field"><label>الدخول التجريبي (DEMO)</label><select id="st-demo"><option value="true" ${st.ALLOW_DEMO_LOGIN !== 'false' ? 'selected' : ''}>مفعّل</option><option value="false" ${st.ALLOW_DEMO_LOGIN === 'false' ? 'selected' : ''}>معطّل</option></select></div>
          </div>
          <button type="submit" class="btn btn-gold btn-sm">💾 حفظ الإعدادات</button>
        </form>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.admin_hr.runCmd('runBackupNow','تم حفظ نسخة احتياطية في Drive ✅')">💾 نسخة احتياطية الآن</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.admin_hr.runCmd('rebuildSystemNow','تم تفريغ الكاش ومزامنة الجداول ✅')">🧹 تفريغ الكاش</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.admin_hr.runCmd('runSelfTest','نجح الفحص الذاتي الشامل ✅')">🧪 فحص النظام الذاتي</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.admin_hr.runCmd('setupAutomationTriggers','تم ضبط المؤقتات اليومية والأسبوعية ✅')">⏰ ضبط المؤقتات</button>
          ${h.spreadsheetUrl ? `<a href="${esc(h.spreadsheetUrl)}" target="_blank" class="btn btn-gold btn-sm">📊 فتح Google Sheet</a>` : ''}
        </div>
        <div class="grid-2">
          <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <h3 class="card-title" style="margin-bottom:8px;">📜 سجل التدقيق الإداري (${auditLogs.length})</h3>
            <div style="max-height:260px;overflow-y:auto;font-size:12px;">
              ${auditLogs.slice(0, 60).map(l => `<div style="padding:5px 0;border-bottom:1px solid var(--border-soft);"><b>${esc(l.actionType)}</b> — ${esc(l.actorName)} <span class="muted">(${esc(l.entityTable)}:${esc(l.entityId)})</span> <span class="muted" dir="ltr">${esc(String(l.createdAt || '').slice(0, 16))}</span></div>`).join('')}
            </div>
          </div>
          <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <h3 class="card-title" style="margin-bottom:8px;">♻️ سلة المحذوفات الذكية (${deletedList.length})</h3>
            <div style="max-height:260px;overflow-y:auto;font-size:12px;">
              ${deletedList.slice(0, 40).map(d => {
                const keyCol = Object.keys(d.record).find(k => /Id$|uid$|serial$/i.test(k)) || 'uid';
                const keyVal = d.record[keyCol];
                return `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid var(--border-soft);">
                  <span><b>${esc(d.sheet)}</b>: ${esc(keyVal)} <span class="muted">(${esc(d.deletedBy)})</span></span>
                  <button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.admin_hr.restoreSoft('${esc(d.sheet)}','${esc(keyCol)}','${esc(keyVal)}')">♻️ استعادة</button>
                </div>`;
              }).join('') || '<p class="muted">لا توجد سجلات محذوفة.</p>'}
            </div>
          </div>
        </div>`;
    },
    async saveSettings(e) {
      e.preventDefault();
      try {
        const res = await api('updateSettings', {
          ORG_NAME: document.getElementById('st-org').value.trim(),
          BOOKING_MIN_DAYS: document.getElementById('st-days').value.trim(),
          GEMINI_MODEL: document.getElementById('st-gem').value.trim(),
          ALLOW_DEMO_LOGIN: document.getElementById('st-demo').value
        });
        state.settings = res.settings || state.settings;
        toast('تم حفظ إعدادات النظام ✅', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    },
    async runCmd(act, okMsg) { try { await api(act, {}); toast(okMsg, 'ok'); this.loadTab(); } catch (e) { toast(e.message, 'err'); } },
    async restoreSoft(sheetName, keyCol, keyVal) { try { await api('restoreDeletedRecord', { sheetName, keyCol, keyVal }); toast('تمت الاستعادة بنجاح ♻️', 'ok'); this.loadTab(); } catch (e) { toast(e.message, 'err'); } }
  });
})();