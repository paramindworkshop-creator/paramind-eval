// ============================================================================
// PARAMIND OS v5.0.0 — mod_points_stars.js
// المهمة: النقاط والإنذارات الهرمية، التعويض والعفو، لوحة الشرف، وبطاقات الوُدّ والرسم
// ============================================================================

(function () {
  const { esc, toast, api, state, flags, isDemo } = window.PM;

  let pwTab = 'leaderboard'; // 'leaderboard' | 'manage' | 'friendly_art'
  let lbMonth = '';
  let lbData = null;
  let pwScope = null;
  let pwLogs = [];
  let selectedTargetUid = '';

  // لوحة الرسم والتلوين الحر للبطاقات الودية
  let artCtx = null;
  let artDrawing = false;
  let artColor = '#e11d48';
  let artSize = 5;
  let artTemplateName = 'صفحة فارغة';

  const COLORING_TEMPLATES = [
    { name: '❤️ قلب التقدير', draw: (ctx, w, h) => { ctx.beginPath(); ctx.moveTo(w/2, h*0.75); ctx.bezierCurveTo(w*0.15, h*0.48, w*0.18, h*0.18, w/2, h*0.33); ctx.bezierCurveTo(w*0.82, h*0.18, w*0.85, h*0.48, w/2, h*0.75); ctx.stroke(); } },
    { name: '⭐ نجمة التميز', draw: (ctx, w, h) => { ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 === 0 ? 75 : 32; const a = (Math.PI / 5) * i - Math.PI / 2; ctx[i ? 'lineTo' : 'moveTo'](w/2 + r * Math.cos(a), h/2 + r * Math.sin(a)); } ctx.closePath(); ctx.stroke(); } },
    { name: '🏆 كأس الإنجاز', draw: (ctx, w, h) => { ctx.strokeRect(w/2 - 42, h*0.2, 84, 72); ctx.beginPath(); ctx.arc(w/2 - 42, h*0.34, 18, Math.PI/2, Math.PI*1.5); ctx.stroke(); ctx.beginPath(); ctx.arc(w/2 + 42, h*0.34, 18, -Math.PI/2, Math.PI/2); ctx.stroke(); ctx.fillRect(w/2 - 6, h*0.2 + 72, 12, 32); ctx.strokeRect(w/2 - 36, h*0.2 + 104, 72, 16); } },
    { name: '🌸 زهرة الامتنان', draw: (ctx, w, h) => { for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; ctx.beginPath(); ctx.arc(w/2 + 36 * Math.cos(a), h/2 + 36 * Math.sin(a), 24, 0, Math.PI * 2); ctx.stroke(); } ctx.beginPath(); ctx.arc(w/2, h/2, 18, 0, Math.PI * 2); ctx.stroke(); } },
    { name: '☀️ شمس الإلهام', draw: (ctx, w, h) => { ctx.beginPath(); ctx.arc(w/2, h/2, 40, 0, Math.PI * 2); ctx.stroke(); for (let i = 0; i < 12; i++) { const a = (Math.PI / 6) * i; ctx.beginPath(); ctx.moveTo(w/2 + 48 * Math.cos(a), h/2 + 48 * Math.sin(a)); ctx.lineTo(w/2 + 74 * Math.cos(a), h/2 + 74 * Math.sin(a)); ctx.stroke(); } } },
    { name: '🎨 صفحة فارغة', draw: () => {} }
  ];

  PM.registerPage('points_warnings', {
    title: 'النقاط، الشرف وبطاقات الوُدّ',
    icon: '💎',
    render() {
      const f = flags();
      const canManage = f.isFounder || f.isLeader;
      if (!canManage && pwTab === 'manage') pwTab = 'leaderboard';

      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">💎 النقاط والانضباط، لوحة الشرف، وبطاقات الوُدّ</h2>
              <div class="muted">نظام هرمي: النائب (تنبيه أخضر + نقاط) | القائد الرئيسي (أخضر + أصفر) | المؤسسون (أحمر + تعويض + عفو).</div>
            </div>
            <input type="month" value="${esc(lbMonth || state.currentMonth || state.serverDate.slice(0, 7))}" style="max-width:170px;" onchange="PM.pages.points_warnings.onMonth(this.value)" />
          </div>

          <div class="tabs-bar">
            <button type="button" class="tab-btn ${pwTab === 'leaderboard' ? 'active' : ''}" onclick="PM.pages.points_warnings.setTab('leaderboard')">🏆 لوحة شرف الأقسام الستة</button>
            ${canManage ? `<button type="button" class="tab-btn ${pwTab === 'manage' ? 'active' : ''}" onclick="PM.pages.points_warnings.setTab('manage')">⚖️ إدارة النقاط والإنذارات</button>` : ''}
            ${!isDemo() ? `<button type="button" class="tab-btn ${pwTab === 'friendly_art' ? 'active' : ''}" onclick="PM.pages.points_warnings.setTab('friendly_art')">🎨 بطاقة وُدّ / رسمة لعضو</button>` : ''}
          </div>

          <div id="pw-body">${this.renderBody()}</div>
        </div>`;
    },
    async onMount() { await this.loadCurrentTab(); },
    setTab(t) { pwTab = t; PM.navigate('points_warnings'); },
    onMonth(m) { lbMonth = m; lbData = null; this.loadCurrentTab(); },
    async loadCurrentTab() {
      const m = lbMonth || state.currentMonth || state.serverDate.slice(0, 7);
      try {
        if (pwTab === 'leaderboard') {
          lbData = await api('getLeaderboard', { monthKey: m });
        } else if (pwTab === 'manage') {
          const [sc, lg] = await Promise.all([
            api('getPointsScope', { selectedTargetUid }),
            api('getPointsLogs', { monthKey: m })
          ]);
          pwScope = sc;
          pwLogs = lg.logs || [];
        }
        const b = document.getElementById('pw-body');
        if (b) b.innerHTML = this.renderBody();
        if (pwTab === 'friendly_art') this.mountArtCanvas();
      } catch (e) { toast(e.message, 'err'); }
    },
    renderBody() {
      if (pwTab === 'leaderboard') return this.renderLeaderboard();
      if (pwTab === 'manage') return this.renderManage();
      return this.renderFriendlyArt();
    },

    renderLeaderboard() {
      if (!lbData) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const depts = lbData.departments || {};
      return `
        <div class="grid-2">
          ${Object.keys(depts).map(dName => {
            const d = depts[dName];
            return `
              <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
                <div class="card-header"><h3 class="card-title">🏛️ ${esc(dName)}</h3></div>
                <div class="grid-2" style="gap:8px;margin-bottom:10px;">
                  <div style="background:rgba(212,175,55,0.1);border:1px solid var(--border-gold);border-radius:10px;padding:8px;">
                    <div class="muted" style="font-size:11px;">👑 متصدر القيادة</div>
                    <b>${esc(d.leaderChampion ? d.leaderChampion.fullName : '—')}</b>
                    ${d.leaderChampion ? `<div class="gold-text" style="font-size:12px;">+${d.leaderChampion.monthlyPoints} شهر (${d.leaderChampion.totalPoints} إجمالي)</div>` : ''}
                  </div>
                  <div style="background:rgba(16,185,129,0.1);border:1px solid rgba(16,185,129,0.4);border-radius:10px;padding:8px;">
                    <div class="muted" style="font-size:11px;">🌟 متصدر الأعضاء</div>
                    <b>${esc(d.memberChampion ? d.memberChampion.fullName : '—')}</b>
                    ${d.memberChampion ? `<div style="color:#6ee7b7;font-size:12px;">+${d.memberChampion.monthlyPoints} شهر (${d.memberChampion.totalPoints} إجمالي)</div>` : ''}
                  </div>
                </div>
                <div class="table-wrap"><table><thead><tr><th>#</th><th>العضو</th><th>نقاط الشهر</th><th>الإجمالي</th></tr></thead><tbody>
                  ${(d.topList || []).slice(0, 5).map((m, i) => `<tr><td>${i + 1}</td><td><b>${esc(m.fullName)}</b></td><td>+${m.monthlyPoints}</td><td><b>${m.totalPoints}</b></td></tr>`).join('') || '<tr><td colspan="4" class="muted">لا توجد بيانات.</td></tr>'}
                </tbody></table></div>
              </div>`;
          }).join('')}
        </div>`;
    },

    renderManage() {
      if (!pwScope) return '<div style="text-align:center;padding:24px;"><span class="spinner"></span></div>';
      const sc = pwScope;
      const members = sc.eligibleMembers || [];
      const presets = sc.presets || [];

      return `
        <div class="grid-2">
          <form onsubmit="PM.pages.points_warnings.submitPw(event)" class="card" style="background:rgba(11,4,22,0.55);margin:0;">
            <h3 class="card-title" style="margin-bottom:10px;">⚡ تطبيق نقاط / مهمة خاصة / تنبيه انضباطي</h3>
            <div class="field"><label>1. اختر العضو المستهدف (نطاقك: ${esc(sc.targetDepartment)}) *</label>
              <select id="pw-uid" required onchange="PM.pages.points_warnings.onPickMember(this.value)">
                <option value="">-- اختر العضو --</option>
                ${members.map(m => `<option value="${esc(m.uid)}" ${selectedTargetUid === m.uid ? 'selected' : ''}>${esc(m.fullName)} (${esc(m.department)} — ${m.points}ن)</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>2. قالب المهمة (يتحدث حسب قسم العضو)</label>
              <select id="pw-preset" onchange="PM.pages.points_warnings.onPickPreset(this.value)">
                <option value="CUSTOM_TASK">✨ مهمة خاصة (تحديد النقاط والمبرر يدوياً)</option>
                ${presets.map(p => `<option value="${esc(p.code)}">${esc(p.label)}</option>`).join('')}
              </select>
            </div>
            <div id="pw-custom-box" class="grid-4" style="gap:8px;">
              <div class="field"><label>نقاط (+/-)</label><input type="number" id="pw-pts" value="2" /></div>
              ${sc.canGrantGreen ? `<div class="field"><label>تنبيه أخضر</label><input type="number" id="pw-grn" min="0" max="${sc.isDeputy ? 4 : 10}" value="0" /></div>` : '<input type="hidden" id="pw-grn" value="0"/>'}
              ${sc.canGrantYellow ? `<div class="field"><label>إنذار أصفر</label><input type="number" id="pw-yel" min="0" value="0" /></div>` : '<input type="hidden" id="pw-yel" value="0"/>'}
              ${sc.canGrantRed ? `<div class="field"><label>إنذار أحمر</label><input type="number" id="pw-red" min="0" value="0" /></div>` : '<input type="hidden" id="pw-red" value="0"/>'}
            </div>
            <div class="field"><label>3. السبب والمبرر الواضح *</label><input type="text" id="pw-reason" required placeholder="اذكر السبب والمهمة بالتفصيل..." /></div>
            <button type="submit" class="btn btn-gold">💾 اعتماد وتطبيق الحركة</button>
          </form>

          ${sc.isFounder ? `
            <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
              <h3 class="card-title" style="margin-bottom:10px;">🛡️ التعويض والعفو السيادي (للمؤسسين)</h3>
              <p class="muted">إزالة تنبيه أخضر (10 نقاط) أو أصفر (25 نقطة)، أو إصدار عفو رسمي وفك تجميد الإنذار الأحمر.</p>
              <div class="field"><label>العضو</label>
                <select id="cmp-uid"><option value="">-- اختر العضو --</option>${members.map(m => `<option value="${esc(m.uid)}">${esc(m.fullName)} (🟢${m.greenWarnings} 🟡${m.yellowWarnings} 🔴${m.redWarnings})</option>`).join('')}</select>
              </div>
              <div class="field"><label>السبب / المهمة التعويضية</label><input type="text" id="cmp-reason" placeholder="إتمام مهمة تعويضية أو قرار عفو..." /></div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-emerald btn-sm" onclick="PM.pages.points_warnings.compensate('GREEN')">✓ إزالة أخضر بالتعويض</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.points_warnings.compensate('YELLOW')">✓ إزالة أصفر بالتعويض</button>
                <button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.points_warnings.pardonRed()">🕊️ عفو وإزالة الأحمر + فك التجميد</button>
              </div>
            </div>
          ` : `
            <div class="card" style="background:rgba(11,4,22,0.55);margin:0;">
              <h3 class="card-title">📜 ضوابط صلاحياتك</h3>
              <ul class="muted" style="line-height:1.9;padding-right:18px;">
                <li>يظهر لك أعضاء قسمك والقوالب المرتبطة بالقسم فقط.</li>
                <li>النائب: منح نقاط + مهمة خاصة + تنبيه أخضر (أقل من 5).</li>
                <li>رئيس القسم: يضاف له الإنذار الأصفر لنوابه وأعضاء قسمه.</li>
                <li>تحويل تلقائي: 5 خضراء = أصفر | 3 صفراء = أحمر وتجميد فوري.</li>
              </ul>
            </div>
          `}
        </div>

        <h4 style="color:var(--gold-light);margin:14px 0 8px;">سجل الحركات (${pwLogs.length}):</h4>
        <div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>العضو</th><th>النقاط</th><th>الإنذارات</th><th>السبب</th><th>بواسطة</th><th>حذف</th></tr></thead><tbody>
          ${pwLogs.slice(0, 120).map(l => `
            <tr>
              <td dir="ltr">${esc(String(l.createdAt || '').slice(0, 10))}</td>
              <td><b>${esc(l.targetName)}</b></td>
              <td><span class="badge ${Number(l.pointsDelta) >= 0 ? 'b-ok' : 'b-err'}">${Number(l.pointsDelta) > 0 ? '+' : ''}${l.pointsDelta}</span></td>
              <td>${l.greenDelta ? '🟢' + l.greenDelta : ''} ${l.yellowDelta ? '🟡' + l.yellowDelta : ''} ${l.redDelta ? '🔴' + l.redDelta : ''}</td>
              <td style="font-size:12px;">${esc(l.reason)}</td>
              <td>${esc(l.actorName)}</td>
              <td>${sc.isFounder ? `<button type="button" class="btn btn-danger btn-sm" onclick="PM.pages.points_warnings.delLog('${esc(l.logId)}')">🗑️</button>` : '—'}</td>
            </tr>`).join('') || '<tr><td colspan="7" class="muted" style="text-align:center;">لا توجد حركات مسجلة.</td></tr>'}
        </tbody></table></div>`;
    },
    async onPickMember(uid) {
      selectedTargetUid = uid;
      try {
        pwScope = await api('getPointsScope', { selectedTargetUid: uid });
        const b = document.getElementById('pw-body'); if (b) b.innerHTML = this.renderManage();
      } catch (e) { toast(e.message, 'err'); }
    },
    onPickPreset(code) {
      const box = document.getElementById('pw-custom-box');
      if (box) box.style.display = code === 'CUSTOM_TASK' ? 'grid' : 'none';
      const p = (pwScope.presets || []).find(x => x.code === code);
      if (p && document.getElementById('pw-reason') && !document.getElementById('pw-reason').value) {
        document.getElementById('pw-reason').value = p.label;
      }
    },
    async submitPw(e) {
      e.preventDefault();
      const preset = document.getElementById('pw-preset').value;
      try {
        await api('applyPointsOrWarning', {
          targetUid: document.getElementById('pw-uid').value,
          presetCode: preset,
          pointsDelta: Number(document.getElementById('pw-pts')?.value || 0),
          greenDelta: Number(document.getElementById('pw-grn')?.value || 0),
          yellowDelta: Number(document.getElementById('pw-yel')?.value || 0),
          redDelta: Number(document.getElementById('pw-red')?.value || 0),
          reason: document.getElementById('pw-reason').value.trim()
        });
        toast('تم تطبيق الحركة وحفظها في السجل ✅', 'ok');
        this.loadCurrentTab();
      } catch (err) { toast(err.message, 'err'); }
    },
    async compensate(level) {
      const uid = document.getElementById('cmp-uid').value;
      if (!uid) { toast('اختر العضو أولاً.', 'warn'); return; }
      try {
        await api('compensateWarning', { targetUid: uid, warningLevel: level, reason: document.getElementById('cmp-reason').value.trim(), waivePointsCost: confirm('هل تريد الإزالة مجاناً دون خصم نقاط التعويض (10 أخضر / 25 أصفر)؟') });
        toast('تمت إزالة الإنذار بالتعويض ✅', 'ok'); this.loadCurrentTab();
      } catch (e) { toast(e.message, 'err'); }
    },
    async pardonRed() {
      const uid = document.getElementById('cmp-uid').value;
      if (!uid) { toast('اختر العضو أولاً.', 'warn'); return; }
      const pts = Number(prompt('عدد النقاط المستردة (اتركها 0 إذا بدون استرداد):', '0') || 0);
      try {
        await api('pardonRedWarning', { targetUid: uid, reason: document.getElementById('cmp-reason').value.trim(), clearAllRed: true, restorePoints: pts });
        toast('تم إصدار العفو الرسمي وفك تجميد الحساب ✅', 'ok'); this.loadCurrentTab();
      } catch (e) { toast(e.message, 'err'); }
    },
    async delLog(logId) {
      if (!confirm('أرشفة الحركة وعكس أثرها على رصيد العضو؟')) return;
      try { await api('deletePointsLog', { logId }); toast('تم التراجع وأرشفة الحركة.', 'info'); this.loadCurrentTab(); }
      catch (e) { toast(e.message, 'err'); }
    },

    // -------- 3. بطاقات الوُدّ والرسم والتلوين الحر للجميع --------
    renderFriendlyArt() {
      const colors = ['#e11d48', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#111827', '#ffffff'];
      return `
        <div class="grid-2">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
              <strong style="color:var(--gold-light);">🎨 لوحة الرسم والتلوين (${esc(artTemplateName)})</strong>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.points_warnings.pickRandomTpl()">🎲 قالب تلوين عشوائي</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.points_warnings.clearArt(true)">⬜ صفحة فارغة</button>
              </div>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">
              ${COLORING_TEMPLATES.map((t, i) => `<button type="button" class="btn btn-outline btn-sm" onclick="PM.pages.points_warnings.applyTpl(${i})">${t.name}</button>`).join('')}
            </div>
            <div class="sig-pad-wrap"><canvas id="art-canvas" class="sig-canvas" width="380" height="240"></canvas></div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px;">
              ${colors.map(c => `<button type="button" onclick="PM.pages.points_warnings.setArtColor('${c}')" style="width:24px;height:24px;border-radius:50%;background:${c};border:2px solid #d4af37;cursor:pointer;"></button>`).join('')}
              <select style="width:auto;padding:4px 8px;" onchange="PM.pages.points_warnings.setArtSize(this.value)">
                <option value="3">رفيع</option><option value="6" selected>متوسط</option><option value="14">تلوين عريض</option>
              </select>
            </div>
          </div>

          <form onsubmit="PM.pages.points_warnings.sendFriendlyCard(event)">
            <div class="field"><label>إرسال إلى عضو أو قائد أو مؤسس *</label>
              <select id="fa-uid" required><option value="">-- اختر المستلم --</option>${state.lightUsers.filter(u => u.uid !== state.currentUser.uid).map(u => `<option value="${esc(u.uid)}">${esc(u.fullName)} (${esc(u.department)})</option>`).join('')}</select>
            </div>
            <div class="field"><label>عنوان البطاقة *</label><input type="text" id="fa-title" required placeholder="مثال: شكراً لروحك الجميلة وتعاونك!" /></div>
            <div class="field"><label>رسالة مكتوبة صادقة (اختياري مع الرسمة أو بدونها)</label><textarea id="fa-body" rows="4" placeholder="اكتب كلمات تقدير أو تشجيع من القلب..."></textarea></div>
            <label style="display:flex;align-items:center;gap:6px;margin-bottom:12px;"><input type="checkbox" id="fa-inc-art" checked /> <span>إرفاق الرسمة / التلوين أعلاه مع الرسالة</span></label>
            <button type="submit" id="btn-fa-send" class="btn btn-gold">💌 إرسال البطاقة وأرشفتها للمستلم</button>
          </form>
        </div>`;
    },
    mountArtCanvas() {
      const c = document.getElementById('art-canvas'); if (!c) return;
      artCtx = c.getContext('2d');
      artCtx.fillStyle = '#ffffff'; artCtx.fillRect(0, 0, c.width, c.height);
      const pos = (e) => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) }; };
      c.onpointerdown = (e) => { e.preventDefault(); c.setPointerCapture(e.pointerId); artDrawing = true; const p = pos(e); artCtx.strokeStyle = artColor; artCtx.lineWidth = artSize; artCtx.lineCap = 'round'; artCtx.lineJoin = 'round'; artCtx.beginPath(); artCtx.moveTo(p.x, p.y); };
      c.onpointermove = (e) => { if (!artDrawing) return; const p = pos(e); artCtx.lineTo(p.x, p.y); artCtx.stroke(); };
      c.onpointerup = () => { artDrawing = false; }; c.onpointercancel = () => { artDrawing = false; };
    },
    setArtColor(c) { artColor = c; },
    setArtSize(s) { artSize = Number(s || 5); },
    clearArt(blank) {
      const c = document.getElementById('art-canvas'); if (!c || !artCtx) return;
      artCtx.fillStyle = '#ffffff'; artCtx.fillRect(0, 0, c.width, c.height);
      if (blank) artTemplateName = 'صفحة فارغة';
    },
    applyTpl(idx) {
      const c = document.getElementById('art-canvas'); if (!c || !artCtx) return;
      this.clearArt(false);
      const tpl = COLORING_TEMPLATES[idx]; artTemplateName = tpl.name;
      artCtx.strokeStyle = '#111827'; artCtx.lineWidth = 2.5;
      tpl.draw(artCtx, c.width, c.height);
    },
    pickRandomTpl() { this.applyTpl(Math.floor(Math.random() * (COLORING_TEMPLATES.length - 1))); },
    async sendFriendlyCard(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-fa-send'); btn.disabled = true;
      const incArt = Boolean(document.getElementById('fa-inc-art')?.checked);
      const c = document.getElementById('art-canvas');
      try {
        await api('saveArchiveAsset', {
          assetScope: 'THANKS_NOTES',
          targetUid: document.getElementById('fa-uid').value,
          title: document.getElementById('fa-title').value.trim(),
          contentBody: document.getElementById('fa-body').value.trim(),
          fileBase64: (incArt && c) ? c.toDataURL('image/png') : '',
          fileName: (incArt && c) ? ('FriendlyCard_' + Date.now() + '.png') : '',
          visibility: 'PUBLIC_CADRE',
          tags: 'بطاقة ود,شكر,' + artTemplateName
        });
        toast('تم إرسال بطاقتك الجميلة وحفظها في كلمات الشكر ✅💌', 'ok');
        document.getElementById('fa-title').value = ''; document.getElementById('fa-body').value = '';
      } catch (err) { toast(err.message, 'err'); }
      btn.disabled = false;
    }
  });
})();