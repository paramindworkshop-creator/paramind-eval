// ============================================================================
// PARAMIND OS v4.2 — mod_workshops_q.js
// المهمة: بوابة الورش وحجز المدربين + نظام الطابور العادل Q-System
// ============================================================================

(function () {
  const { esc, toast, api, state, getUserName } = window.PM;

  let wsFilter = 'ALL'; // ALL | SCHEDULED | COMPLETED | MINE
  let qTasksList = [];

  function trackBadge(track) {
    const t = String(track || '');
    if (t.indexOf('وعي') !== -1) return '<span class="badge b-info">' + esc(t) + '</span>';
    if (t.indexOf('قدرات') !== -1) return '<span class="badge b-gold">' + esc(t) + '</span>';
    if (t.indexOf('عافية') !== -1) return '<span class="badge b-ok">' + esc(t) + '</span>';
    if (t.indexOf('إتاحة') !== -1) return '<span class="badge b-warn">' + esc(t) + '</span>';
    return '<span class="badge b-gold">' + esc(t || 'عام') + '</span>';
  }

  function statusBadge(st) {
    if (st === 'COMPLETED') return '<span class="badge b-ok">مكتملة</span>';
    if (st === 'CANCELLED') return '<span class="badge b-err">ملغاة</span>';
    return '<span class="badge b-warn">مجدولة</span>';
  }

  // ---------------- 1. صفحة الورش وبوابة المدربين ----------------
  PM.registerPage('workshops', {
    title: 'الورش وبوابة المدربين',
    icon: '📅',
    render() {
      const u = state.currentUser;
      const isManager = ['FOUNDER', 'LEADER', 'ME_LEADER'].includes(u.role);
      const isTrainer = u.role === 'TRAINER' || Boolean(u.hrMeta && u.hrMeta.isTrainer);
      const canBook = isManager || isTrainer;

      const list = (state.workshops || []).filter(w => {
        if (wsFilter === 'SCHEDULED') return w.status === 'SCHEDULED';
        if (wsFilter === 'COMPLETED') return w.status === 'COMPLETED';
        if (wsFilter === 'MINE') {
          return String(w.trainerUid) === u.uid || String(w.coTrainerUid) === u.uid || String(w.trainerName).indexOf(u.name) !== -1;
        }
        return true;
      }).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">📅 جدول الورش وبوابة حجز المدربين</h2>
              <div class="muted">قاعدة الحجز المسبق: ${esc(state.settings.BOOKING_MIN_DAYS || '14')} يوماً (مع منع تكرار نفس السياق في نفس الأسبوع)</div>
            </div>
            ${canBook ? `<button class="btn btn-gold" onclick="PM.pages.workshops.openWorkshopModal()">➕ حجز / إضافة ورشة</button>` : ''}
          </div>

          <div class="tabs-bar">
            <button class="tab-btn ${wsFilter === 'ALL' ? 'active' : ''}" onclick="PM.pages.workshops.setFilter('ALL')">الكل (${state.workshops.length})</button>
            <button class="tab-btn ${wsFilter === 'SCHEDULED' ? 'active' : ''}" onclick="PM.pages.workshops.setFilter('SCHEDULED')">المجدولة</button>
            <button class="tab-btn ${wsFilter === 'COMPLETED' ? 'active' : ''}" onclick="PM.pages.workshops.setFilter('COMPLETED')">المنفّذة</button>
            ${isTrainer ? `<button class="tab-btn ${wsFilter === 'MINE' ? 'active' : ''}" onclick="PM.pages.workshops.setFilter('MINE')">ورشاتي</button>` : ''}
          </div>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الرمز</th>
                  <th>الورشة والمسار</th>
                  <th>التاريخ والوقت</th>
                  <th>المدرب / المشارك</th>
                  <th>الطاقم التشغيلي (Q)</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                ${list.length ? list.map(w => {
                  const canEditThis = u.role === 'FOUNDER' || isManager || (isTrainer && (String(w.trainerUid) === u.uid || String(w.coTrainerUid) === u.uid));
                  const trainersTxt = esc(w.trainerName || '—') + (w.coTrainerName ? '<br><span class="muted" style="font-size:11px;">+ ' + esc(w.coTrainerName) + '</span>' : '');
                  const crewTxt = [
                    w.facilitatorUid ? 'ميسر: ' + esc(getUserName(w.facilitatorUid)) : '',
                    w.evaluatorUid ? 'مقيم: ' + esc(getUserName(w.evaluatorUid)) : '',
                    w.designerUid ? 'تصميم: ' + esc(getUserName(w.designerUid)) : ''
                  ].filter(Boolean).join('<br>') || '<span class="muted">لم يُوزّع بعد</span>';

                  return `
                    <tr>
                      <td class="mono" style="font-weight:800;color:var(--gold-light);">${esc(w.wsId)}</td>
                      <td>
                        <b>${esc(w.title)}</b><br>
                        ${trackBadge(w.track)}
                        ${w.topics ? `<div class="muted" style="font-size:11px;margin-top:4px;max-width:290px;">${esc(w.topics)}</div>` : ''}
                      </td>
                      <td><b>${esc(w.date)}</b><br><span class="muted" style="font-size:11.5px;">${esc(w.time || '')}</span></td>
                      <td>${trainersTxt}</td>
                      <td style="font-size:11.5px;line-height:1.6;">${crewTxt}</td>
                      <td>${statusBadge(w.status)}</td>
                      <td>
                        <div style="display:flex;gap:5px;flex-wrap:wrap;">
                          ${w.whatsappLink ? `<a href="${esc(w.whatsappLink)}" target="_blank" class="btn btn-emerald btn-sm">واتساب</a>` : ''}
                          ${canEditThis ? `<button class="btn btn-outline btn-sm" onclick="PM.pages.workshops.openWorkshopModal('${esc(w.wsId)}')">✏️ تعديل</button>` : ''}
                          ${u.role === 'FOUNDER' ? `<button class="btn btn-danger btn-sm" onclick="PM.pages.workshops.deleteWorkshop('${esc(w.wsId)}')">🗑️</button>` : ''}
                        </div>
                      </td>
                    </tr>`;
                }).join('') : '<tr><td colspan="7" style="text-align:center;padding:24px;" class="muted">لا توجد ورش ضمن هذا التصنيف.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    },
    setFilter(f) {
      wsFilter = f;
      PM.navigate('workshops');
    },
    openWorkshopModal(wsId) {
      const u = state.currentUser;
      const isFounder = u.role === 'FOUNDER';
      const isManager = ['FOUNDER', 'LEADER', 'ME_LEADER'].includes(u.role);
      const w = wsId ? state.workshops.find(x => String(x.wsId) === String(wsId)) : null;

      const trainersPool = state.users.filter(x => x.role === 'TRAINER' || (x.hrMeta && x.hrMeta.isTrainer) || x.role === 'FOUNDER');
      const trainerOpts = `<option value="">-- اختر من القائمة أو اكتب الاسم يدوياً --</option>` +
        trainersPool.map(t => `<option value="${esc(t.uid)}" ${(w && w.trainerUid === t.uid) ? 'selected' : ''}>${esc(t.name)} (${esc(t.uid)})</option>`).join('');
      const coOpts = `<option value="">-- بدون مدرب مشارك --</option>` +
        trainersPool.map(t => `<option value="${esc(t.uid)}" ${(w && w.coTrainerUid === t.uid) ? 'selected' : ''}>${esc(t.name)} (${esc(t.uid)})</option>`).join('');

      PM.openModal(`
        <h3 class="card-title" style="margin-bottom:14px;">${w ? '✏️ تعديل الورشة: ' + esc(w.wsId) : '➕ حجز / إضافة ورشة تدريبية'}</h3>
        <form onsubmit="PM.pages.workshops.saveWorkshop(event)">
          <input type="hidden" id="ws-orig-id" value="${esc(w ? w.wsId : '')}" />
          <div class="grid-2">
            <div class="field">
              <label>عنوان الورشة *</label>
              <input type="text" id="ws-title" required value="${esc(w ? w.title : '')}" placeholder="مثال: الذكاء العاطفي" />
            </div>
            <div class="field">
              <label>المسار التدريبي *</label>
              <select id="ws-track">
                ${['وعي (نفسي)', 'قدرات (مهارات)', 'عافية (صحي)', 'إتاحة (لغات وثقافات)'].map(tr =>
                  `<option value="${esc(tr)}" ${(w && String(w.track).indexOf(tr.split(' ')[0]) !== -1) ? 'selected' : ''}>${esc(tr)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="field">
              <label>تاريخ البدء *</label>
              <input type="date" id="ws-date" required value="${esc(w ? w.date : '')}" />
            </div>
            <div class="field">
              <label>الوقت / الفترة (مثال: 8:00 - 10:00)</label>
              <input type="text" id="ws-time" value="${esc(w ? w.time : '8:00 - 10:00')}" placeholder="8:00 - 10:00 أو (24-26/12)" />
            </div>
          </div>

          ${isManager ? `
            <div class="grid-2">
              <div class="field">
                <label>المدرب الأساسي (اختر أو اتركه لكتابة الاسم)</label>
                <select id="ws-tr-uid" onchange="PM.pages.workshops.onTrainerPick()">${trainerOpts}</select>
              </div>
              <div class="field">
                <label>المدرب المشارك (اختياري)</label>
                <select id="ws-co-uid">${coOpts}</select>
              </div>
              <div class="field">
                <label>اسم المدرب النصي</label>
                <input type="text" id="ws-tr-name" value="${esc(w ? w.trainerName : '')}" />
              </div>
              <div class="field">
                <label>بريد المدرب</label>
                <input type="email" id="ws-tr-email" dir="ltr" value="${esc(w ? w.trainerEmail : '')}" />
              </div>
            </div>
          ` : ''}

          <div class="grid-2">
            <div class="field">
              <label>وسم السياق (لمنع تكرار نفس الموضوع في نفس الأسبوع)</label>
              <input type="text" id="ws-context" value="${esc(w ? w.contextTag : '')}" placeholder="مثال: الذكاء العاطفي" />
            </div>
            <div class="field">
              <label>حالة الورشة</label>
              <select id="ws-status" ${!isManager ? 'disabled' : ''}>
                <option value="SCHEDULED" ${(!w || w.status === 'SCHEDULED') ? 'selected' : ''}>مجدولة (SCHEDULED)</option>
                <option value="COMPLETED" ${(w && w.status === 'COMPLETED') ? 'selected' : ''}>منفّذة / سابقة (COMPLETED)</option>
                <option value="CANCELLED" ${(w && w.status === 'CANCELLED') ? 'selected' : ''}>ملغاة (CANCELLED)</option>
              </select>
            </div>
          </div>

          <div class="field">
            <label>المحاور الرئيسية للورشة</label>
            <textarea id="ws-topics" rows="2" placeholder="1. المحور الأول 2. المحور الثاني...">${esc(w ? w.topics : '')}</textarea>
          </div>

          <div class="grid-2">
            <div class="field">
              <label>رابط قروب الواتساب</label>
              <input type="url" id="ws-wa" dir="ltr" value="${esc(w ? w.whatsappLink : '')}" />
            </div>
            <div class="field">
              <label>رابط فرصة منصة «نحنُ»</label>
              <input type="url" id="ws-nahno" dir="ltr" value="${esc(w ? w.nahnoLink : '')}" />
            </div>
          </div>

          <div class="field">
            <label>ملاحظات عامة / جوائز</label>
            <input type="text" id="ws-notes" value="${esc(w ? w.notes : '')}" />
          </div>

          ${isFounder ? `
            <div class="grid-2" style="background:rgba(212,175,55,0.1);padding:10px;border-radius:10px;margin-bottom:12px;">
              <label style="display:flex;align-items:center;gap:8px;margin:0;cursor:pointer;">
                <input type="checkbox" id="ws-override-14" ${w ? 'checked' : ''} />
                <span>تجاوز شرط الـ 14 يوماً (لإضافة ورش سابقة أو عاجلة)</span>
              </label>
              <div class="field" style="margin:0;">
                <input type="text" id="ws-custom-id" dir="ltr" value="${esc(w ? w.wsId : '')}" placeholder="رقم مخصص مثل WS-2026-12 (اتركه فارغاً للتوليد)" />
              </div>
            </div>
          ` : ''}

          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="PM.closeModal()">إلغاء</button>
            <button type="submit" id="btn-save-ws" class="btn btn-gold">💾 حفظ الورشة ومزامنة Calendar وDrive</button>
          </div>
        </form>
      `);
    },
    onTrainerPick() {
      const uid = document.getElementById('ws-tr-uid')?.value;
      const u = PM.getUser(uid);
      if (u) {
        document.getElementById('ws-tr-name').value = u.name;
        document.getElementById('ws-tr-email').value = u.email || '';
      }
    },
    async saveWorkshop(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-save-ws');
      btn.disabled = true;
      const origId = document.getElementById('ws-orig-id').value;
      const coUid = document.getElementById('ws-co-uid')?.value || '';
      const coUser = coUid ? PM.getUser(coUid) : null;
      const customId = document.getElementById('ws-custom-id')?.value.trim() || '';

      const payload = {
        originalWsId: origId,
        wsId: customId || origId,
        isEdit: Boolean(origId),
        title: document.getElementById('ws-title').value.trim(),
        track: document.getElementById('ws-track').value,
        date: document.getElementById('ws-date').value,
        time: document.getElementById('ws-time').value.trim(),
        contextTag: document.getElementById('ws-context').value.trim(),
        status: document.getElementById('ws-status').value,
        topics: document.getElementById('ws-topics').value.trim(),
        whatsappLink: document.getElementById('ws-wa').value.trim(),
        nahnoLink: document.getElementById('ws-nahno').value.trim(),
        notes: document.getElementById('ws-notes').value.trim(),
        override14Days: Boolean(document.getElementById('ws-override-14')?.checked)
      };

      const trUidEl = document.getElementById('ws-tr-uid');
      if (trUidEl) {
        payload.trainerUid = trUidEl.value;
        payload.trainerName = document.getElementById('ws-tr-name').value.trim();
        payload.trainerEmail = document.getElementById('ws-tr-email').value.trim();
        payload.coTrainerUid = coUid;
        payload.coTrainerName = coUser ? coUser.name : '';
      }

      try {
        const res = await api('bookWorkshop', payload);
        if (res.workshop) {
          const idx = state.workshops.findIndex(x => String(x.wsId) === String(origId || res.workshop.wsId));
          if (idx !== -1) state.workshops[idx] = res.workshop;
          else state.workshops.unshift(res.workshop);
        }
        PM.closeModal();
        toast(res.calendarWarning || 'تم حفظ الورشة وتحديث Calendar ومجلد Drive ✅', res.calendarWarning ? 'warn' : 'ok');
        PM.navigate('workshops');
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
      }
    },
    async deleteWorkshop(wsId) {
      if (!confirm('هل أنت متأكد من حذف الورشة ' + wsId + ' نهائياً؟')) return;
      try {
        await api('deleteWorkshop', { wsId: wsId });
        state.workshops = state.workshops.filter(w => String(w.wsId) !== String(wsId));
        toast('تم حذف الورشة.', 'info');
        PM.navigate('workshops');
      } catch (err) { toast(err.message, 'err'); }
    }
  });

  // ---------------- 2. صفحة نظام الطابور العادل Q-System ----------------
  const SLOT_AR = {
    PRIMARY_FACILITATOR: 'ميسّر أساسي (+2)',
    BACKUP_FACILITATOR: 'ميسّر احتياطي (+1)',
    PRIMARY_EVALUATOR: 'مقيّم أساسي (+2)',
    BACKUP_EVALUATOR: 'مقيّم احتياطي (+1)',
    DESIGNER: 'مصمم الورشة (+2)'
  };

  PM.registerPage('q_system', {
    title: 'نظام الطابور العادل (Q)',
    icon: '⚖️',
    render() {
      const u = state.currentUser;
      const isManager = ['FOUNDER', 'LEADER', 'ME_LEADER'].includes(u.role);
      const schedWs = (state.workshops || []).filter(w => w.status === 'SCHEDULED');

      return `
        ${isManager ? `
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">⚖️ محرك التوزيع التلقائي العادل (Fair Q-System)</h2>
                <div class="muted">يستبعد تلقائياً: المدرب والمدرب المشارك، المجازين، ومن لديهم إنذارات صفراء/حمراء في الأدوار الأساسية.</div>
              </div>
            </div>
            <div class="grid-3" style="align-items:end;">
              <div class="field" style="margin:0;">
                <label>اختر الورشة المجدولة لتوزيع طاقمها</label>
                <select id="q-ws-select">
                  ${schedWs.map(w => `<option value="${esc(w.wsId)}">${esc(w.wsId)} — ${esc(w.title)} (${esc(w.date)})</option>`).join('')}
                </select>
              </div>
              <label style="display:flex;align-items:center;gap:8px;margin:0;padding-bottom:10px;">
                <input type="checkbox" id="q-force-reassign" />
                <span>إلغاء التوزيع المعلق وإعادة التوزيع</span>
              </label>
              <button class="btn btn-gold" onclick="PM.pages.q_system.runAssign()">⚡ توزيع الطاقم الخماسي الآن</button>
            </div>
          </div>
        ` : ''}

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📋 سجل مهام الطابور العادل</h3>
            <button class="btn btn-outline btn-sm" onclick="PM.pages.q_system.loadTasks(true)">🔄 تحديث السجل</button>
          </div>
          <div id="q-tasks-table-wrap"><div style="text-align:center;padding:24px;"><span class="spinner"></span></div></div>
        </div>
      `;
    },
    onMount() {
      this.loadTasks(false);
    },
    async loadTasks(force) {
      const box = document.getElementById('q-tasks-table-wrap');
      try {
        qTasksList = await PM.loadModule('Q_TASKS', force);
        const u = state.currentUser;
        const isManager = ['FOUNDER', 'LEADER', 'ME_LEADER'].includes(u.role);
        if (!box) return;
        if (!qTasksList.length) {
          box.innerHTML = '<p class="muted">لا توجد مهام طابور مسندة حالياً.</p>';
          return;
        }
        box.innerHTML = `
          <div class="table-wrap">
            <table>
              <thead><tr><th>الورشة</th><th>الدور</th><th>المكلّف</th><th>النقاط</th><th>الحالة</th><th>الإجراء</th></tr></thead>
              <tbody>
                ${qTasksList.map(t => `
                  <tr>
                    <td><b>${esc(t.wsTitle)}</b><br><span class="muted mono" style="font-size:11px;">${esc(t.wsId)}</span></td>
                    <td>${esc(SLOT_AR[t.roleSlot] || t.roleSlot)}</td>
                    <td><b>${esc(t.assignedName)}</b> <span class="muted mono">(${esc(t.assignedUid)})</span></td>
                    <td><span class="badge b-gold">+${Number(t.pointsReward || 0)}</span></td>
                    <td>${t.status === 'COMPLETED' ? '<span class="badge b-ok">معتمدة ✓</span>' : (t.status === 'CANCELLED' ? '<span class="badge b-err">ملغاة</span>' : '<span class="badge b-warn">قيد التنفيذ</span>')}</td>
                    <td>
                      <div style="display:flex;gap:5px;">
                        ${isManager && t.status === 'ASSIGNED' ? `<button class="btn btn-emerald btn-sm" onclick="PM.pages.q_system.completeTask('${esc(t.taskId)}')">✓ اعتماد وإضافة النقاط</button>` : ''}
                        ${u.role === 'FOUNDER' ? `<button class="btn btn-danger btn-sm" onclick="PM.pages.q_system.deleteTask('${esc(t.taskId)}')">🗑️</button>` : ''}
                      </div>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>`;
      } catch (e) {
        if (box) box.innerHTML = `<div class="badge b-err">${esc(e.message)}</div>`;
      }
    },
    async runAssign() {
      const wsId = document.getElementById('q-ws-select')?.value;
      const forceReassign = Boolean(document.getElementById('q-force-reassign')?.checked);
      if (!wsId) { toast('لا توجد ورش مجدولة مختارة.', 'warn'); return; }
      try {
        const res = await api('assignQTeam', { wsId: wsId, forceReassign: forceReassign });
        if (res.workshop) {
          const idx = state.workshops.findIndex(w => w.wsId === wsId);
          if (idx !== -1) state.workshops[idx] = res.workshop;
        }
        toast('تم توزيع الطاقم الخماسي بنجاح بعدالة تامة ⚡', 'ok');
        this.loadTasks(true);
      } catch (e) { toast(e.message, 'err'); }
    },
    async completeTask(taskId) {
      if (!confirm('تأكيد إنجاز المهمة وإضافة نقاطها وزيادة عداد الورش التجريبية للعضو؟')) return;
      try {
        const res = await api('completeQTask', { taskId: taskId });
        toast('تم اعتماد المهمة ومنح +' + res.awardedPoints + ' نقطة بنجاح ✅', 'ok');
        this.loadTasks(true);
      } catch (e) { toast(e.message, 'err'); }
    },
    async deleteTask(taskId) {
      if (!confirm('حذف مهمة الطابور من السجل؟')) return;
      try {
        await api('deleteQTask', { taskId: taskId });
        toast('تم حذف المهمة.', 'info');
        this.loadTasks(true);
      } catch (e) { toast(e.message, 'err'); }
    }
  });
})();