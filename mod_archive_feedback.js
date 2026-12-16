// ============================================================================
// PARAMIND OS v5.0.0 — mod_archive_feedback.js
// المهمة: الأرشيف العُشاري + ملف الورشة + الأفكار والشكاوى السرية + حول وSOP
// ============================================================================

(function () {
  const { esc, toast, api, state, flags, isDemo, resizeImageDataUrl } = window.PM;

  let afTab = 'archive'; // 'archive' | 'feedback' | 'about_stars' | 'sop_loc'
  let arcCat = 'ALL';
  let arcSearch = '';
  let archiveData = null;
  let aboutData = null;
  let workshops = [];

  PM.registerPage('archive_about', {
    title: 'الأرشيف، الشكاوى وحول المبادرة',
    icon: '🗂️',
    render() {
      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">🗂️ الأرشيف العُشاري الذكي، الشكاوى السرية، وهوية PARAMIND</h2>
              <div class="muted">كل جزئية من المبادرة محفوظة ومفهرسة بشكل مستقل مع ملف ورشة شامل ودليل التوطين.</div>
            </div>
          </div>
          <div class="tabs-bar">
            <button type="button" class="tab-btn ${afTab === 'archive' ? 'active' : ''}" onclick="PM.pages.archive_about.setTab('archive')">🗄️ الأرشيف الذكي (10 أقسام)</button>
            <button type="button" class="tab-btn ${afTab === 'feedback' ? 'active' : ''}" onclick="PM.pages.archive_about.setTab('feedback')">💡 الأفكار والشكاوى السرية</button>
            <button type="button" class="tab-btn ${afTab === 'about_stars' ? 'active' : ''}" onclick="PM.pages.archive_about.setTab('about_stars')">🌟 حول المبادرة ونجوم الشهر</button>
            <button type="button" class="tab-btn ${afTab === 'sop_loc' ? 'active' : ''}" onclick="PM.pages.archive_about.setTab('sop_loc')">📘 أدلة SOP والتوطين</button>
          </div>
          <div id="af-body">${this.renderBody()}</div>
        </div>`;
    },
    async onMount() {
      if (!workshops.length) {
        try { const r = await api('listWorkshops', { sortOrder: 'DESC' }); workshops = r.workshops || []; } catch (e) {}
      }
      await this.loadTab();
    },
    setTab(t) { afTab = t; PM.navigate('archive_about'); },
    async loadTab() {
      try {
        if (afTab === 'archive' || afTab === 'feedback') {
          archiveData = await api('getSmartArchive', { category: arcCat, searchQuery: arcSearch });
        }
        if (afTab === 'about_stars' || afTab === 'sop_loc') {
          aboutData = await api('getAboutAndAchievements', {});
        }
        const b = document.getElementById('af-body'); if (b) b.innerHTML = this.renderBody();
      } catch (e) { toast(e.message, 'err'); }
    },
    renderBody() {
      if (afTab === 'archive') return this.renderArchive();
      if (afTab === 'feedback') return this.renderFeedback();
      if (afTab === 'about_stars') return this.renderAbout();
      return this.renderSopLoc();
    },

    // -------- 1. الأرشيف الذكي العُشاري --------
    renderArchive() {
      if (!archiveData) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const labels = archiveData.categoryLabels || {};
      const counts = archiveData.categoryCounts || {};
      const assets = archiveData.assets || [];

      return `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" style="max-width:230px;" placeholder="🔍 بحث في الأرشيف..." value="${esc(arcSearch)}" onchange="PM.pages.archive_about.onSearch(this.value)" />
            <select style="max-width:240px;" onchange="if(this.value) PM.pages.archive_about.openDossier(this.value)">
              <option value="">📁 فتح ملف ورشة شامل (Dossier)...</option>
              ${workshops.map(w => `<option value="${esc(w.wsId)}">${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}
            </select>
          </div>
          ${!isDemo() ? `<button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.archive_about.openAddAsset()">➕ رفع / أرشفة عنصر جديد</button>` : ''}
        </div>

        <div class="tabs-bar">
          <button type="button" class="tab-btn ${arcCat === 'ALL' ? 'active' : ''}" onclick="PM.pages.archive_about.pickCat('ALL')">الكل (${assets.length})</button>
          ${Object.keys(labels).map(k => `<button type="button" class="tab-btn ${arcCat === k ? 'active' : ''}" onclick="PM.pages.archive_about.pickCat('${k}')">${esc(labels[k])} (${counts[k] || 0})</button>`).join('')}
        </div>

        <div class="grid-3">
          ${assets.length ? assets.map(a => `
            <div class="card" style="background:rgba(11,4,22,0.6);margin:0;">
              <div style="display:flex;justify-content:space-between;gap:6px;align-items:flex-start;">
                <span class="badge b-gold">${esc(labels[a.category] || a.category)}</span>
                <span class="muted" style="font-size:11px;">${esc(String(a.createdAt || '').slice(0, 10))}</span>
              </div>
              <h4 style="margin:8px 0 4px;font-size:14px;">${esc(a.title)}</h4>
              ${a.targetName ? `<div class="muted" style="font-size:11.5px;">الموجّه إليه: <b>${esc(a.targetName)}</b></div>` : ''}
              ${a.contentBody ? `<p class="muted" style="font-size:12px;margin:6px 0;white-space:pre-line;">${esc(a.contentBody)}</p>` : ''}
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:11.5px;">
                <span class="muted">بواسطة: ${esc(a.uploadedByName || a.uploadedBy)}</span>
                <div style="display:flex;gap:5px;">
                  ${a.fileUrl ? `<a href="${esc(a.fileUrl)}" target="_blank" class="btn btn-emerald btn-sm">فتح</a>` : ''}
                  ${(flags().isFounder || a.uploadedByUid === state.currentUser.uid) && !isDemo() ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.archive_about.delAsset('${esc(a.assetId)}')">🗑️</button>` : ''}
                </div>
              </div>
            </div>`).join('') : '<p class="muted">لا توجد ملفات في هذا التصنيف حالياً.</p>'}
        </div>`;
    },
    pickCat(c) { arcCat = c; this.loadTab(); },
    onSearch(v) { arcSearch = v; this.loadTab(); },
    openAddAsset() {
      const labels = (archiveData && archiveData.categoryLabels) || {};
      PM.openModal(`
        <h3 class="card-title">➕ أرشفة ملف أو مادة جديدة</h3>
        <form onsubmit="PM.pages.archive_about.saveAsset(event)">
          <div class="grid-2">
            <div class="field"><label>التصنيف *</label><select id="as-cat">${Object.keys(labels).map(k => `<option value="${k}">${esc(labels[k])}</option>`).join('')}</select></div>
            <div class="field"><label>الورشة المرتبطة (اختياري)</label><select id="as-ws"><option value="">-- عام --</option>${workshops.map(w => `<option value="${esc(w.wsId)}">${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>العنوان *</label><input type="text" id="as-title" required /></div>
          <div class="field"><label>الوصف / الملخص</label><textarea id="as-body" rows="2"></textarea></div>
          <div class="grid-2">
            <div class="field"><label>رفع ملف مباشر (حتى 20MB)</label><input type="file" id="as-file" /></div>
            <div class="field"><label>أو رابط خارجي (Drive/Canva)</label><input type="url" id="as-url" dir="ltr" /></div>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button><button type="submit" id="btn-as-go" class="btn btn-gold">💾 حفظ وأرشفة</button></div>
        </form>
      `);
    },
    saveAsset(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-as-go'); btn.disabled = true;
      const fInp = document.getElementById('as-file');
      const sendReq = async (b64, fname) => {
        try {
          await api('saveArchiveAsset', {
            assetScope: document.getElementById('as-cat').value,
            wsId: document.getElementById('as-ws').value,
            title: document.getElementById('as-title').value.trim(),
            contentBody: document.getElementById('as-body').value.trim(),
            fileUrl: document.getElementById('as-url').value.trim(),
            fileBase64: b64 || undefined, fileName: fname || undefined
          });
          PM.closeModal(); toast('تم الحفظ في الأرشيف الذكي ✅', 'ok'); this.loadTab();
        } catch (err) { toast(err.message, 'err'); btn.disabled = false; }
      };
      if (fInp.files[0]) {
        const file = fInp.files[0], r = new FileReader();
        r.onload = ev => sendReq(ev.target.result, file.name);
        r.readAsDataURL(file);
      } else sendReq('', '');
    },
    async delAsset(assetId) {
      if (!confirm('حذف العنصر الأرشيفي؟')) return;
      try { await api('saveArchiveAsset', { assetId, deleteAsset: true }); this.loadTab(); } catch (e) { toast(e.message, 'err'); }
    },
    async openDossier(wsId) {
      PM.openModal('<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>');
      try {
        const d = await api('getWorkshopDossier', { wsId });
        PM.openModal(`
          <h3 class="card-title">📁 ملف الورشة المتكامل: ${esc(d.workshop.title)} (${esc(d.workshop.wsId)})</h3>
          <div class="grid-4" style="margin:10px 0;">
            <div class="kpi-box"><div><div class="kpi-lbl">الأصول والملفات</div><div class="kpi-num">${d.assets.length}</div></div></div>
            <div class="kpi-box"><div><div class="kpi-lbl">تقييمات M&E</div><div class="kpi-num">${d.workshopEvals.length}</div></div></div>
            <div class="kpi-box"><div><div class="kpi-lbl">التقارير</div><div class="kpi-num">${d.reports.length}</div></div></div>
            <div class="kpi-box"><div><div class="kpi-lbl">الشهادات</div><div class="kpi-num">${d.certificates.length}</div></div></div>
          </div>
          <p class="muted">الحضور المسجل: <b>${d.attendance.length}</b> • المهام الموكلة: <b>${d.tasks.length}</b></p>
          ${d.assets.length ? `<ul style="padding-right:18px;font-size:13px;">${d.assets.map(a => `<li><a href="${esc(a.fileUrl)}" target="_blank" class="gold-text">${esc(a.title)}</a></li>`).join('')}</ul>` : ''}
          <div style="text-align:left;"><button type="button" class="btn btn-gold btn-sm" onclick="PM.closeModal()">إغلاق</button></div>
        `);
      } catch (e) { PM.closeModal(); toast(e.message, 'err'); }
    },

    // -------- 2. الأفكار والشكاوى السرية --------
    renderFeedback() {
      if (!archiveData) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const tickets = archiveData.tickets || [];
      const f = flags();
      return `
        <div class="grid-2">
          ${!isDemo() ? `
            <form onsubmit="PM.pages.archive_about.submitTicket(event)" class="card" style="background:rgba(11,4,22,0.55);margin:0;">
              <h3 class="card-title" style="margin-bottom:8px;">💡 قدّم فكرة تطويرية أو شكوى سرية تامة</h3>
              <div class="grid-2">
                <div class="field"><label>النوع</label><select id="tk-type"><option value="IDEA">💡 فكرة تطويرية (عامة للتصويت)</option><option value="SUGGESTION">🔧 اقتراح تشغيلي</option><option value="COMPLAINT">🔒 شكوى إدارية سرية</option></select></div>
                <div class="field"><label>الخصوصية</label><select id="tk-anon"><option value="false">باسمي الصريح</option><option value="true">🕵️ مجهول الهوية تماماً (مشفر حتى بالشيت)</option></select></div>
              </div>
              <div class="field"><label>العنوان *</label><input type="text" id="tk-title" required /></div>
              <div class="field"><label>التفاصيل *</label><textarea id="tk-desc" required rows="3"></textarea></div>
              <button type="submit" class="btn btn-gold">🚀 إرسال الآن</button>
            </form>
          ` : '<div class="card"><p class="muted">إرسال المشاركات معطّل في وضع الاستكشاف التجريبي.</p></div>'}

          <div style="display:flex;flex-direction:column;gap:8px;max-height:420px;overflow-y:auto;">
            ${tickets.length ? tickets.map(t => `
              <div class="card" style="background:rgba(11,4,22,0.55);margin:0;padding:12px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <div><span class="badge ${t.ticketType === 'COMPLAINT' ? 'b-err' : 'b-gold'}">${esc(t.ticketType)}</span> <b>${esc(t.title)}</b></div>
                  <span class="badge b-info">${esc(t.status)}</span>
                </div>
                <p class="muted" style="margin:6px 0;">${esc(t.description)}</p>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
                  <span class="muted">المرسل: <b>${esc(t.authorName)}</b></span>
                  <div style="display:flex;gap:6px;">
                    ${t.ticketType !== 'COMPLAINT' && !isDemo() ? `<button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.archive_about.upvote('${esc(t.ticketId)}')">👍 ${t.upvotesCount}</button>` : ''}
                    ${f.isFounder ? `<button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.archive_about.replyTicket('${esc(t.ticketId)}')">💬 رد / قرار</button>` : ''}
                  </div>
                </div>
                ${t.adminReply ? `<div style="margin-top:6px;padding:7px 10px;background:rgba(16,185,129,0.12);border-radius:8px;font-size:12px;"><b style="color:#6ee7b7;">رد الإدارة:</b> ${esc(t.adminReply)}</div>` : ''}
              </div>`).join('') : '<p class="muted">لا توجد تذاكر متاحة للعرض.</p>'}
          </div>
        </div>`;
    },
    async submitTicket(e) {
      e.preventDefault();
      try {
        await api('submitComplaintOrIdea', {
          ticketType: document.getElementById('tk-type').value,
          isAnonymous: document.getElementById('tk-anon').value === 'true',
          title: document.getElementById('tk-title').value.trim(),
          description: document.getElementById('tk-desc').value.trim()
        });
        toast('تم الإرسال بنجاح ✅', 'ok'); this.loadTab();
      } catch (err) { toast(err.message, 'err'); }
    },
    async upvote(ticketId) { try { await api('upvoteIdea', { ticketId }); this.loadTab(); } catch (e) { toast(e.message, 'err'); } },
    async replyTicket(ticketId) {
      const reply = prompt('اكتب رد الإدارة الرسمي:'); if (reply === null) return;
      const st = prompt('الحالة (UNDER_REVIEW / APPROVED / IMPLEMENTED / RESOLVED / REJECTED):', 'APPROVED') || 'APPROVED';
      const pts = Number(prompt('مكافأة نقاط للفكرة (اترك 0 إذا شكوى أو بدون مكافأة):', '0') || 0);
      try { await api('updateComplaintOrIdea', { ticketId, status: st, adminReply: reply, rewardPoints: pts }); toast('تم تحديث التذكرة ✅', 'ok'); this.loadTab(); }
      catch (e) { toast(e.message, 'err'); }
    },

    // -------- 3. حول المبادرة ونجوم الشهر --------
    renderAbout() {
      if (!aboutData) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const c = aboutData.counters || {};
      const idn = aboutData.identity || {};
      const stars = aboutData.monthlyStars || [];
      return `
        <div class="card" style="background:rgba(11,4,22,0.6);border-color:var(--gold);">
          <h3 class="card-title">${esc(idn.nameAr)}</h3>
          <p class="muted" style="margin:6px 0;"><b>الرؤية:</b> ${esc(idn.visionAr)}<br><b>الرسالة:</b> ${esc(idn.missionAr)}</p>
        </div>
        <div class="grid-4" style="margin:12px 0;">
          <div class="kpi-box"><div><div class="kpi-lbl">الورش المنجزة (فعلية/تجريبية)</div><div class="kpi-num">${c.regularWorkshops} / ${c.trialWorkshops}</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">إجمالي المستفيدين</div><div class="kpi-num">${c.totalBeneficiaries}</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">ساعات «نحنُ» المعتمدة</div><div class="kpi-num">${c.totalNahnoHours} س</div></div></div>
          <div class="kpi-box"><div><div class="kpi-lbl">الكوادر / المدربون / الشهادات</div><div class="kpi-num" style="font-size:17px;">${c.activeCadreCount} / ${c.certifiedTrainersCount} / ${c.certificatesIssuedCount}</div></div></div>
        </div>
        <div class="card-header">
          <h3 class="card-title">🌟 لوحة نجوم الشهر والمكرمين (${stars.length})</h3>
          ${flags().canManageMonthlyStars ? `<button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.archive_about.openAddStar()">➕ إضافة نجم شهر</button>` : ''}
        </div>
        <div class="grid-3">
          ${stars.length ? stars.map(s => `
            <div class="card" style="background:rgba(11,4,22,0.6);text-align:center;margin:0;border-color:var(--gold);">
              ${s.photoUrl ? `<img src="${esc(s.photoUrl)}" style="width:76px;height:76px;border-radius:50%;object-fit:cover;border:2px solid var(--gold);margin-bottom:6px;" />` : '<div style="font-size:36px;">🌟</div>'}
              <div style="font-weight:900;color:var(--gold-light);">${esc(s.fullName)}</div>
              <div class="badge b-gold" style="margin:4px 0;">${esc(s.badgeTitleAr)} (${esc(s.monthKey)})</div>
              <p class="muted" style="font-size:12px;">${esc(s.citationText)}</p>
              ${flags().isFounder ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.archive_about.delStar('${esc(s.starId)}')">🗑️</button>` : ''}
            </div>`).join('') : '<p class="muted">لم يُضف نجوم شهر بعد.</p>'}
        </div>`;
    },
    openAddStar() {
      PM.openModal(`
        <h3 class="card-title">🌟 تكريم نجم شهر جديد</h3>
        <form onsubmit="PM.pages.archive_about.saveStar(event)">
          <div class="grid-2">
            <div class="field"><label>العضو</label><select id="st-u"><option value="">-- اختر --</option>${state.lightUsers.map(u => `<option value="${esc(u.uid)}">${esc(u.fullName)} (${esc(u.department)})</option>`).join('')}</select></div>
            <div class="field"><label>الشهر</label><input type="month" id="st-m" value="${esc(state.currentMonth)}" /></div>
            <div class="field"><label>اللقب</label><input type="text" id="st-badge" value="نجم الشهر المتميز" /></div>
            <div class="field"><label>صورة (اختياري)</label><input type="file" id="st-img" accept="image/*" /></div>
          </div>
          <div class="field"><label>سبب التكريم *</label><input type="text" id="st-cit" required /></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button><button type="submit" class="btn btn-gold">💾 اعتماد النجم</button></div>
        </form>
      `);
    },
    saveStar(e) {
      e.preventDefault();
      const fInp = document.getElementById('st-img');
      const sendReq = async (b64) => {
        try {
          await api('saveMonthlyStarsMedia', { userUid: document.getElementById('st-u').value, monthKey: document.getElementById('st-m').value, badgeTitleAr: document.getElementById('st-badge').value, citationText: document.getElementById('st-cit').value, photoBase64: b64 || undefined });
          PM.closeModal(); toast('تم تكريم نجم الشهر ✅', 'ok'); this.loadTab();
        } catch (err) { toast(err.message, 'err'); }
      };
      if (fInp.files[0]) {
        const r = new FileReader();
        r.onload = ev => resizeImageDataUrl(ev.target.result, 500, 500, sendReq);
        r.readAsDataURL(fInp.files[0]);
      } else sendReq('');
    },
    async delStar(starId) { if (!confirm('حذف نجم الشهر؟')) return; await api('saveMonthlyStarsMedia', { starId, deleteStar: true }); this.loadTab(); },

    // -------- 4. أدلة SOP والتوطين --------
    renderSopLoc() {
      if (!aboutData) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const sops = aboutData.sopGuides || [];
      const locs = aboutData.localizationGuide || [];
      const f = flags();
      return `
        <div class="card-header"><h3 class="card-title">📘 أدلة وإجراءات العمل القياسية (SOP)</h3>
          ${f.canManageSopLocalization ? `<button type="button" class="btn btn-gold btn-sm" onclick="PM.pages.archive_about.openAddSop()">➕ إضافة/تعديل SOP</button>` : ''}
        </div>
        <div class="grid-2" style="margin-bottom:16px;">
          ${sops.map(s => `
            <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
              <div style="display:flex;justify-content:space-between;"><span class="badge b-gold">${esc(s.code)}</span><span class="muted">${esc(s.department)}</span></div>
              <h4 style="margin:6px 0;">${esc(s.titleAr || s.title)}</h4>
              <p class="muted" style="font-size:12px;">${esc(s.summaryAr || s.summary)}</p>
              <ol style="padding-right:18px;font-size:12px;line-height:1.7;">${(s.steps || []).map(st => `<li>${esc(st)}</li>`).join('')}</ol>
            </div>`).join('')}
        </div>
        <div class="card-header"><h3 class="card-title">📍 دليل التوطين والمحافظات (${locs.length})</h3>
          ${f.canManageSopLocalization ? `<button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.archive_about.openAddLoc()">➕ إضافة محافظة/شريك</button>` : ''}
        </div>
        <div class="table-wrap"><table><thead><tr><th>المحافظة</th><th>الإقليم</th><th>الشريك / القاعة</th><th>الورش</th><th>ملاحظات</th></tr></thead><tbody>
          ${locs.map(l => `<tr><td><b>${esc(l.govName)}</b></td><td>${esc(l.region)}</td><td>${esc(l.partnerOrVenue)}</td><td>${l.workshopsDone}</td><td>${esc(l.notes)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted" style="text-align:center;">لا توجد سجلات توطين مضافة بعد.</td></tr>'}
        </tbody></table></div>`;
    },
    openAddSop() {
      const code = prompt('رمز الدليل (مثل SOP-05):', 'SOP-05'); if (!code) return;
      const title = prompt('عنوان الدليل:'); if (!title) return;
      const steps = prompt('الخطوات (افصل بينها بـ | ):', 'الخطوة الأولى | الخطوة الثانية') || '';
      api('saveSopOrLocalization', { code, titleAr: title, steps: steps.split('|') }).then(() => this.loadTab()).catch(e => toast(e.message, 'err'));
    },
    openAddLoc() {
      const govName = prompt('اسم المحافظة:'); if (!govName) return;
      const partnerOrVenue = prompt('اسم الشريك / القاعة:') || '';
      api('saveSopOrLocalization', { recordType: 'LOCALIZATION', govName, partnerOrVenue }).then(() => this.loadTab()).catch(e => toast(e.message, 'err'));
    }
  });
})();