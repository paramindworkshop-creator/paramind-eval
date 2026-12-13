// ============================================================================
// PARAMIND OS v4.2 — mod_points_warnings.js
// المهمة: النقاط الجاهزة والمخصصة، وحوكمة الإنذارات (5 أخضر=أصفر، 3 أصفر=أحمر)
// ============================================================================

(function () {
  const { esc, toast, api, state } = window.PM;

  const TASK_PRESETS = [
    { group: 'التنسيق والتيسير', label: 'ميسّر أساسي للورشة (+2)', delta: 2, reason: 'ميسّر أساسي للورشة' },
    { group: 'التنسيق والتيسير', label: 'ميسّر احتياطي (+1)', delta: 1, reason: 'ميسّر احتياطي للورشة' },
    { group: 'التنسيق والتيسير', label: 'تغطية ميسّر معتذر (+3)', delta: 3, reason: 'تغطية طارئة لميسّر معتذر' },
    { group: 'التنسيق والتيسير', label: 'إنشاء قروب الورشة وإضافة الطاقم (+1)', delta: 1, reason: 'إنشاء قروب الورشة' },
    { group: 'التنسيق والتيسير', label: 'إرسال التذكيرات ورابط الحضور (+1)', delta: 1, reason: 'إرسال التذكيرات والمتابعة' },
    { group: 'التنسيق والتيسير', label: 'إضافة 5 أرقام مشتركين (+1)', delta: 1, reason: 'إضافة أرقام المشتركين لقروب الورشة' },
    { group: 'التنسيق والتيسير', label: 'إضافة 20 رقم مشترك (+4)', delta: 4, reason: 'إضافة أرقام المشتركين (20 رقماً)' },
    { group: 'التصميم', label: 'تصميم معتمد (غلاف / محاور / بوست) (+2)', delta: 2, reason: 'إنجاز تصميم معتمد' },
    { group: 'التصميم', label: 'محاولة تصميم (+1)', delta: 1, reason: 'محاولة تصميم' },
    { group: 'التصميم', label: 'فيديو إبداعي / AI (+3)', delta: 3, reason: 'فيديو إبداعي / AI' },
    { group: 'التقييم والمتابعة', label: 'مقيّم أساسي للورشة (+2)', delta: 2, reason: 'مقيّم أساسي للورشة' },
    { group: 'التقييم والمتابعة', label: 'مقيّم احتياطي للورشة (+1)', delta: 1, reason: 'مقيّم احتياطي للورشة' },
    { group: 'التقييم والمتابعة', label: 'التواصل مع المدرب بعد 48 ساعة (+1)', delta: 1, reason: 'التواصل مع المدرب بعد 48 ساعة' },
    { group: 'التقييم والمتابعة', label: 'إتمام قوائم التقييم الأسبوعية (+3)', delta: 3, reason: 'إتمام قوائم التقييم الأسبوعية' },
    { group: 'القيادة والمهام العامة', label: 'حضور اجتماع دوري (+2)', delta: 2, reason: 'حضور اجتماع دوري' },
    { group: 'القيادة والمهام العامة', label: 'استقبال الجدد وشرح الأنظمة (+1)', delta: 1, reason: 'استقبال الجدد وتوضيح الأنظمة' },
    { group: 'القيادة والمهام العامة', label: 'توزيع المهام الدورية (+2)', delta: 2, reason: 'توزيع المهام الدورية' },
    { group: 'القيادة والمهام العامة', label: 'حل خلاف / مبادرة تطويرية (+1)', delta: 1, reason: 'حل خلاف / مبادرة تطويرية' },
    { group: 'القيادة والمهام العامة', label: 'خصم تأخير أو تقصير (-1)', delta: -1, reason: 'خصم تأخير في التسليم' },
    { group: 'القيادة والمهام العامة', label: 'خصم غياب غير مبرر (-2)', delta: -2, reason: 'خصم غياب غير مبرر' }
  ];

  PM.registerPage('points_warnings', {
    title: 'النقاط والإنذارات',
    icon: '🏆',
    render() {
      const u = state.currentUser;
      const isFounder = u.role === 'FOUNDER';
      const isLeader = ['FOUNDER', 'LEADER', 'ME_LEADER'].includes(u.role);

      const eligibleTargets = state.users.filter(m => {
        if (m.status === 'OFFBOARDED' || m.status === 'TERMINATED') return false;
        if (isFounder) return true;
        return m.department === u.department && m.uid !== u.uid && !['FOUNDER', 'LEADER', 'ME_LEADER'].includes(m.role);
      });

      return `
        <div class="card" style="border-color:rgba(245,158,11,0.45);background:rgba(245,158,11,0.08);">
          <div style="font-size:13px;line-height:1.8;">
            <strong style="color:#fcd34d;">⚖️ لائحة المساءلة المعتمدة:</strong>
            كل <b>5 تنبيهات خضراء</b> تتحول تلقائياً إلى <b>إنذار أصفر واحد</b>،
            وكل <b>3 إنذارات صفراء</b> تؤدي تلقائياً إلى <b>إنذار أحمر وتصفير الرصيد وتجميد الحساب</b>.
            (إصدار الإنذار الأصفر والأحمر وتعديل الأرصدة المباشر صلاحية حصرية للمؤسسين فقط).
          </div>
        </div>

        ${isLeader ? `
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">🏆 تسجيل النقاط والتنبيهات</h2>
              <span class="badge b-gold">${isFounder ? 'صلاحية الإدارة العليا الشاملة' : 'صلاحية قائد قسم: ' + esc(u.department)}</span>
            </div>
            <form onsubmit="PM.pages.points_warnings.submitAction(event)">
              <div class="grid-3">
                <div class="field">
                  <label>العضو المستهدف *</label>
                  <select id="pw-target" required>
                    <option value="">-- اختر العضو --</option>
                    ${eligibleTargets.map(m => `<option value="${esc(m.uid)}">${esc(m.name)} (${esc(m.department)} • رصيد: ${m.points})</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label>نوع الإجراء *</label>
                  <select id="pw-type" onchange="PM.pages.points_warnings.onTypeChange()">
                    <option value="POINTS">➕ إضافة / خصم نقاط</option>
                    <option value="GREEN">🟢 توجيه تنبيه أخضر</option>
                    ${isFounder ? `
                      <option value="YELLOW">🟡 إصدار إنذار أصفر (مؤسسين)</option>
                      <option value="RED">🔴 إصدار إنذار أحمر + تجميد (مؤسسين)</option>
                      <option value="SET_EXACT">🎯 تعيين الرصيد لرقم محدد (مؤسسين)</option>
                      <option value="CLEAR_WARNINGS">🧹 تصفير الإنذارات وفك التجميد (مؤسسين)</option>
                    ` : ''}
                  </select>
                </div>
                <div class="field">
                  <label>ربط بورشة (اختياري)</label>
                  <select id="pw-ws">
                    <option value="">-- بدون ربط بورشة --</option>
                    ${state.workshops.map(w => `<option value="${esc(w.wsId)}">${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}
                  </select>
                </div>
              </div>

              <div class="grid-3">
                <div class="field">
                  <label>قالب مهمة جاهز (يسرّع التعبئة)</label>
                  <select id="pw-preset" onchange="PM.pages.points_warnings.applyPreset()">
                    <option value="">-- اختر مهمة جاهزة أو اكتب يدوياً --</option>
                    ${TASK_PRESETS.map((p, idx) => `<option value="${idx}">[${esc(p.group)}] ${esc(p.label)}</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label id="pw-delta-lbl">عدد النقاط (+ أو -)</label>
                  <input type="number" id="pw-delta" value="2" />
                </div>
                <div class="field">
                  <label>السبب والمبرر الرسمي *</label>
                  <input type="text" id="pw-reason" required placeholder="مثال: ميسّر أساسي ورشة الذكاء العاطفي..." />
                </div>
              </div>

              <div style="text-align:left;">
                <button type="submit" id="btn-pw-submit" class="btn btn-gold">💾 تنفيذ وتسجيل في السجل</button>
              </div>
            </form>
          </div>
        ` : ''}

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📜 سجل حركات النقاط والإنذارات</h3>
            <span class="badge b-info">${(state.pointsLog || []).length} حركة</span>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>التاريخ</th><th>العضو</th><th>القسم</th><th>النوع</th><th>النقاط</th><th>الإنذار</th><th>السبب والورشة</th><th>بواسطة</th>${isFounder ? '<th>حذف</th>' : ''}</tr></thead>
              <tbody>
                ${(state.pointsLog && state.pointsLog.length) ? state.pointsLog.map(l => `
                  <tr>
                    <td dir="ltr" style="font-size:11.5px;">${esc(String(l.createdAt || '').slice(0, 16).replace('T', ' '))}</td>
                    <td><b>${esc(l.targetName)}</b> <span class="muted mono">(${esc(l.targetUid)})</span></td>
                    <td>${esc(l.department)}</td>
                    <td><span class="badge b-gold">${esc(l.type)}</span></td>
                    <td>${Number(l.delta || 0) !== 0 ? `<b style="color:${l.delta > 0 ? '#6ee7b7' : '#fca5a5'};">${l.delta > 0 ? '+' : ''}${l.delta}</b>` : '—'}</td>
                    <td>${l.warningLevel && l.warningLevel !== 'NONE' ? `<span class="badge b-warn">${esc(l.warningLevel)}</span>` : '—'}</td>
                    <td>${esc(l.reason)} ${l.wsId ? `<span class="badge b-info mono">${esc(l.wsId)}</span>` : ''}</td>
                    <td>${esc(l.actorName)}</td>
                    ${isFounder ? `<td><button class="btn btn-danger btn-sm" onclick="PM.pages.points_warnings.deleteLog('${esc(l.logId)}')">🗑️</button></td>` : ''}
                  </tr>`).join('') : '<tr><td colspan="9" style="text-align:center;padding:20px;" class="muted">لا توجد حركات مسجلة في السجل بعد.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    },
    onTypeChange() {
      const t = document.getElementById('pw-type').value;
      const lbl = document.getElementById('pw-delta-lbl');
      const inp = document.getElementById('pw-delta');
      if (t === 'SET_EXACT') { lbl.textContent = 'الرصيد الجديد الدقيق'; inp.value = 0; }
      else if (t === 'GREEN' || t === 'YELLOW' || t === 'RED' || t === 'CLEAR_WARNINGS') { lbl.textContent = 'خصم/تعديل نقاط إضافي (0 للبدون)'; inp.value = 0; }
      else { lbl.textContent = 'عدد النقاط (+ أو -)'; inp.value = 2; }
    },
    applyPreset() {
      const idx = document.getElementById('pw-preset').value;
      if (idx === '') return;
      const p = TASK_PRESETS[Number(idx)];
      if (!p) return;
      document.getElementById('pw-delta').value = p.delta;
      document.getElementById('pw-reason').value = p.reason;
    },
    async submitAction(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-pw-submit');
      btn.disabled = true;
      const type = document.getElementById('pw-type').value;
      const delta = Number(document.getElementById('pw-delta').value || 0);
      const payload = {
        targetUid: document.getElementById('pw-target').value,
        type: type,
        wsId: document.getElementById('pw-ws').value,
        delta: delta,
        exactPoints: type === 'SET_EXACT' ? delta : undefined,
        reason: document.getElementById('pw-reason').value.trim()
      };
      try {
        await api('addPointsWarning', payload);
        toast('تم تنفيذ العملية وتحديث السجل بنجاح ✅', 'ok');
        await PM.syncNow(false);
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
      }
    },
    async deleteLog(logId) {
      if (!confirm('حذف هذا السجل من سجل الحركات؟')) return;
      try {
        await api('deletePointsLog', { logId: logId });
        toast('تم حذف السجل.', 'info');
        await PM.syncNow(false);
      } catch (err) { toast(err.message, 'err'); }
    }
  });
})();