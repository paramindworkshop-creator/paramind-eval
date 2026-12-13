// ============================================================================
// PARAMIND OS v4.2 — mod_certs_drive.js (FIXED & HARDENED)
// المهمة: مصنع الشهادات المتسلسلة PDF، أرشيف Drive، وصندوق الشكاوى السرية
// ============================================================================

(function () {
  const { esc, toast, api, state, loadModule, openPrintableReport } = window.PM;

  let certsList = [];
  let driveFiles = [];
  let ticketsList = [];

  // ---------------- 1. مصنع الشهادات المتسلسلة ----------------
  PM.registerPage('certificates', {
    title: 'الشهادات المعتمدة',
    icon: '🎓',
    render() {
      const u = state.currentUser;
      const isMgr = ['FOUNDER', 'LEADER', 'ME_LEADER'].includes(u.role);

      return `
        ${isMgr ? `
          <div class="grid-2">
            <!-- إصدار فردي -->
            <div class="card">
              <div class="card-header"><h2 class="card-title">🎓 إصدار شهادة فردية معتمدة</h2></div>
              <form onsubmit="PM.pages.certificates.issueSingle(event)">
                <div class="grid-2" style="gap:8px;">
                  <div class="field">
                    <label>الورشة</label>
                    <select id="cert-ws" onchange="PM.pages.certificates.onPickWs()">
                      <option value="GENERAL">-- شهادة عامة --</option>
                      ${state.workshops.map(w => `<option value="${esc(w.wsId)}">${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field"><label>عنوان الورشة *</label><input type="text" id="cert-ws-title" required value="ورشة تدريبية معتمدة" /></div>
                </div>
                <div class="grid-2" style="gap:8px;">
                  <div class="field"><label>اسم المستفيد *</label><input type="text" id="cert-name" required /></div>
                  <div class="field"><label>البريد الإلكتروني</label><input type="email" id="cert-email" dir="ltr" /></div>
                  <div class="field"><label>الصفة / الدور</label><input type="text" id="cert-role" value="مشارك" /></div>
                  <div class="field"><label>تاريخ الإصدار</label><input type="date" id="cert-date" value="${new Date().toISOString().slice(0, 10)}" /></div>
                </div>
                <input type="hidden" id="cert-tr-uid" value="" />
                <label style="display:flex;align-items:center;gap:6px;margin-bottom:10px;"><input type="checkbox" id="cert-send-mail" /> <span>إرسال الشهادة PDF بالبريد الإلكتروني للمستفيد تلقائياً</span></label>
                <button type="submit" id="btn-cert-one" class="btn btn-gold">🖨️ إصدار الشهادة وتوثيقها</button>
              </form>
            </div>

            <!-- إصدار جماعي -->
            <div class="card">
              <div class="card-header"><h2 class="card-title">⚡ إصدار دفعة شهادات (حتى 25 دفعة)</h2></div>
              <p class="muted" style="margin-top:0;font-size:12px;">يُدرج توقيع المؤسسَين + توقيع المدرب تلقائياً (إن وُجد للمدرب توقيع مسجل)، وإلا تصدر بتوقيع المؤسسَين فقط.</p>
              <div class="field">
                <label>استيراد قائمة من Excel / CSV (الأعمدة: الاسم، البريد، الصفة اختياري)</label>
                <input type="file" accept=".xlsx,.xls,.csv" onchange="PM.pages.certificates.importBatchFile(event)" />
              </div>
              <div class="field">
                <label>أو الصق الأسماء (سطر لكل شخص: الاسم, البريد)</label>
                <textarea id="cert-batch-txt" rows="4" placeholder="أحمد محمد العلي, ahmed@gmail.com&#10;سارة خالد, sara@gmail.com"></textarea>
              </div>
              <label style="display:flex;align-items:center;gap:6px;margin-bottom:10px;"><input type="checkbox" id="cert-batch-mail" /> <span>إرسال بالإيميل لكل مستفيد</span></label>
              <button id="btn-cert-batch" class="btn btn-emerald" onclick="PM.pages.certificates.issueBatch()">🎓 إصدار دفعة الشهادات الآن</button>
            </div>
          </div>
        ` : ''}

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">🏅 سجل الشهادات الصادرة</h3>
            <button class="btn btn-outline btn-sm" onclick="PM.pages.certificates.loadCerts(true)">🔄 تحديث</button>
          </div>
          <div id="certs-table-box"><div style="text-align:center;padding:20px;"><span class="spinner"></span></div></div>
        </div>
      `;
    },
    onMount() { this.loadCerts(false); },
    onPickWs() {
      const wsId = document.getElementById('cert-ws').value;
      const w = state.workshops.find(x => x.wsId === wsId);
      document.getElementById('cert-ws-title').value = w ? w.title : 'ورشة تدريبية معتمدة';
      document.getElementById('cert-tr-uid').value = w ? (w.trainerUid || '') : '';
    },
    importBatchFile(evt) {
      const f = evt.target.files[0];
      if (!f) return;
      const isCsv = f.name.toLowerCase().endsWith('.csv');

      if (typeof XLSX === 'undefined') {
        if (!isCsv) {
          toast('مكتبة Excel غير متاحة دون اتصال، يرجى حفظ الملف بصيغة CSV أو لصق الأسماء مباشرة.', 'warn');
          return;
        }
        const rCsv = new FileReader();
        rCsv.onload = (e) => {
          const lines = String(e.target.result || '').split(/\r?\n/).slice(1).map(l => l.trim()).filter(Boolean);
          document.getElementById('cert-batch-txt').value = lines.slice(0, 25).join('\n');
          toast('تم تحميل ' + Math.min(25, lines.length) + ' صفاً من CSV.', 'info');
        };
        rCsv.readAsText(f, 'UTF-8');
        return;
      }

      const r = new FileReader();
      r.onload = (e) => {
        try {
          const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
          const lines = rows.map(row => {
            const vals = Object.values(row);
            const n = row['الاسم'] || row['الاسم الكامل'] || row['Name'] || vals[0] || '';
            const em = row['البريد الإلكتروني'] || row['البريد'] || row['Email'] || vals.find(v => String(v).indexOf('@') !== -1) || '';
            const rl = row['الصفة'] || row['الدور'] || row['Role'] || '';
            return [String(n).trim(), String(em).trim(), String(rl).trim()].filter(Boolean).join(', ');
          }).filter(Boolean);
          document.getElementById('cert-batch-txt').value = lines.slice(0, 25).join('\n');
          toast('تم تحميل ' + Math.min(25, lines.length) + ' اسماً (الحد الأقصى 25 للدفعة).', 'info');
        } catch (err) {
          toast('تعذر قراءة الملف: ' + err.message, 'err');
        }
      };
      r.readAsArrayBuffer(f);
    },
    async issueSingle(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-cert-one');
      if (btn) btn.disabled = true;
      try {
        const res = await api('generateCertificate', {
          wsId: document.getElementById('cert-ws').value,
          wsTitle: document.getElementById('cert-ws-title').value.trim(),
          recipientName: document.getElementById('cert-name').value.trim(),
          recipientEmail: document.getElementById('cert-email').value.trim(),
          role: document.getElementById('cert-role').value.trim(),
          issueDate: document.getElementById('cert-date').value,
          trainerUid: document.getElementById('cert-tr-uid').value,
          sendEmail: Boolean(document.getElementById('cert-send-mail').checked),
          fallbackSignatures: window.PARAMIND_SIGNATURES || {}
        });
        toast('تم إصدار الشهادة ' + res.certificate.serial + ' بنجاح ✅', 'ok');
        this.loadCerts(true);
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    },
    async issueBatch() {
      const raw = document.getElementById('cert-batch-txt').value.trim();
      if (!raw) { toast('أدخل قائمة الأسماء أولاً.', 'warn'); return; }
      const defaultRole = document.getElementById('cert-role').value.trim() || 'مشارك';
      const recipients = raw.split('\n').map(l => {
        const parts = l.split(/[,،\t]/);
        return {
          name: (parts[0] || '').trim(),
          email: (parts[1] || '').trim(),
          role: (parts[2] || '').trim() || defaultRole
        };
      }).filter(x => x.name);
      if (recipients.length > 25) { toast('الحد الأقصى للدفعة 25 شهادة.', 'warn'); return; }

      const btn = document.getElementById('btn-cert-batch');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ جارٍ التوليد...'; }
      try {
        const res = await api('issueBatchCertificates', {
          wsId: document.getElementById('cert-ws').value,
          wsTitle: document.getElementById('cert-ws-title').value.trim(),
          issueDate: document.getElementById('cert-date').value,
          trainerUid: document.getElementById('cert-tr-uid').value,
          sendEmail: Boolean(document.getElementById('cert-batch-mail').checked),
          recipients: recipients,
          fallbackSignatures: window.PARAMIND_SIGNATURES || {}
        });
        toast(`تم إصدار ${res.issuedCount} شهادة بنجاح (أُرسل بالبريد: ${res.emailedCount}) 🎓`, 'ok');
        this.loadCerts(true);
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '🎓 إصدار دفعة الشهادات الآن'; }
      }
    },
    async loadCerts(force) {
      const box = document.getElementById('certs-table-box');
      if (!box) return;
      try {
        certsList = await loadModule('CERTIFICATES', force);
        if (!certsList.length) { box.innerHTML = '<p class="muted">لا توجد شهادات صادرة.</p>'; return; }
        const isF = state.currentUser.role === 'FOUNDER';
        box.innerHTML = `<div class="table-wrap"><table><thead><tr><th>التسلسل</th><th>المستفيد</th><th>الورشة</th><th>الصفة</th><th>التاريخ</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
          ${certsList.map(c => `
            <tr>
              <td class="mono" style="font-weight:800;color:var(--gold-light);">${esc(c.serial)}</td>
              <td><b>${esc(c.recipientName)}</b><br><span class="muted" style="font-size:11px;" dir="ltr">${esc(c.recipientEmail)}</span></td>
              <td>${esc(c.wsTitle)}</td>
              <td>${esc(c.role)}</td>
              <td>${esc(c.issueDate)}</td>
              <td><span class="badge ${c.status === 'REVOKED' ? 'b-err' : 'b-ok'}">${c.status === 'REVOKED' ? 'ملغاة' : 'معتمدة'}</span></td>
              <td>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                  ${c.driveUrl ? `<a href="${esc(c.driveUrl)}" target="_blank" class="btn btn-emerald btn-sm">📄 Drive PDF</a>` : ''}
                  <button class="btn btn-gold btn-sm" onclick="PM.pages.certificates.printCert('${esc(c.serial)}')">🖨️</button>
                  <button class="btn btn-outline btn-sm" onclick="PM.pages.certificates.copyVerify('${esc(c.serial)}')">🔗</button>
                  ${isF && c.status !== 'REVOKED' ? `<button class="btn btn-danger btn-sm" title="إلغاء الاعتماد" onclick="PM.pages.certificates.revoke('${esc(c.serial)}')">🚫</button>` : ''}
                  ${isF ? `<button class="btn btn-danger btn-sm" title="حذف السجل" onclick="PM.pages.certificates.delCert('${esc(c.serial)}')">🗑️</button>` : ''}
                </div>
              </td>
            </tr>`).join('')}
        </tbody></table></div>`;
      } catch (e) { box.innerHTML = `<div class="badge b-err">${esc(e.message)}</div>`; }
    },
    printCert(serial) {
      const c = certsList.find(x => x.serial === serial);
      if (!c) return;
      const w = state.workshops.find(x => x.wsId === c.wsId);
      openPrintableReport({
        title: 'شهادة تقدير ومشاركة معتمدة',
        subtitle: 'وثيقة رسمية صادرة من مبادرة PARAMIND — الرقم التسلسلي: ' + c.serial,
        signatureMode: 'CERT',
        trainerUid: c.trainerUid || (w && w.trainerUid) || '',
        trainerName: (w && w.trainerName) || '',
        bodyHtml: `
          <div style="text-align:center;padding:28px 18px;border:4px double #d4af37;border-radius:16px;background:#fcfaff;">
            <div style="font-size:16px;color:#475569;">تُمنح هذه الشهادة بكل فخر واعتزاز إلى:</div>
            <div style="font-size:28px;font-weight:900;color:#1a0d30;margin:14px 0;border-bottom:2px solid #d4af37;display:inline-block;padding:4px 26px;">${esc(c.recipientName)}</div>
            <div style="font-size:15px;color:#334155;">وذلك تقديراً للمشاركة الفاعلة بصفة (<b>${esc(c.role)}</b>) في الورشة التدريبية:</div>
            <div style="font-size:20px;font-weight:800;color:#7c3aed;margin-top:10px;">« ${esc(c.wsTitle)} »</div>
            <div style="margin-top:16px;font-size:12px;color:#64748b;">تاريخ الإصدار: <b>${esc(c.issueDate)}</b> | الرقم التسلسلي: <b class="mono">${esc(c.serial)}</b></div>
          </div>`
      });
    },
    copyVerify(serial) {
      const url = window.location.origin + window.location.pathname + '?verify=' + encodeURIComponent(serial);
      navigator.clipboard.writeText(url).then(() => toast('تم نسخ رابط التحقق من الشهادة ✅', 'ok'));
    },
    async revoke(serial) {
      if (!confirm('هل تريد إلغاء صلاحية الشهادة ' + serial + '؟')) return;
      try {
        await api('revokeCertificate', { serial: serial });
        toast('تم إلغاء الشهادة.', 'info');
        this.loadCerts(true);
      } catch (e) { toast(e.message, 'err'); }
    },
    async delCert(serial) {
      if (!confirm('تحذير: حذف سجل الشهادة ' + serial + ' نهائياً من قاعدة البيانات؟')) return;
      try {
        await api('deleteCertificate', { serial: serial });
        toast('تم حذف سجل الشهادة.', 'info');
        this.loadCerts(true);
      } catch (e) { toast(e.message, 'err'); }
    }
  });

  // ---------------- 2. الأرشيف السحابي والشكاوى السرية ----------------
  PM.registerPage('drive_complaints', {
    title: 'أرشيف Drive والشكاوى',
    icon: '📁',
    render() {
      const isF = state.currentUser.role === 'FOUNDER';
      return `
        <div class="grid-2">
          <!-- رفع ملفات إلى Google Drive -->
          <div class="card">
            <div class="card-header"><h2 class="card-title">☁️ رفع الملفات إلى أرشيف Google Drive</h2></div>
            <form onsubmit="PM.pages.drive_complaints.uploadDrive(event)">
              <div class="grid-2" style="gap:8px;">
                <div class="field">
                  <label>الورشة المرتبطة</label>
                  <select id="drv-ws">
                    <option value="">-- مجلد عام --</option>
                    ${state.workshops.map(w => `<option value="${esc(w.wsId)}">${esc(w.wsId)} — ${esc(w.title)}</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label>التصنيف</label>
                  <select id="drv-cat">
                    <option value="SLIDES">حقيبة تدريبية / عرض تقديمي</option>
                    <option value="DESIGN">تصميم / بوستر</option>
                    <option value="REPORT">تقرير PDF</option>
                    <option value="TEMPLATE">قالب رسمي للمبادرة</option>
                    <option value="MEMBER_DOC">وثيقة عضو</option>
                  </select>
                </div>
              </div>
              <div class="field"><label>اختر الملف (حتى 20 ميجابايت)</label><input type="file" id="drv-file" required /></div>
              <button type="submit" id="btn-drv-up" class="btn btn-gold">📤 رفع وأرشفة في Drive</button>
            </form>
          </div>

          <!-- صندوق الشكاوى والمقترحات السرية -->
          <div class="card">
            <div class="card-header"><h2 class="card-title">🛡️ صندوق الشكاوى والمقترحات والحوكمة</h2></div>
            <form onsubmit="PM.pages.drive_complaints.submitTicket(event)">
              <div class="grid-2" style="gap:8px;">
                <div class="field">
                  <label>النوع</label>
                  <select id="fb-cat">
                    <option value="SUGGESTION">مقترح تطويري</option>
                    <option value="COMPLAINT">شكوى إدارية / تنظيمية</option>
                    <option value="GOVERNANCE">بلاغ حوكمة / تجاوز لائحة</option>
                    <option value="TECH">مشكلة تقنية</option>
                  </select>
                </div>
                <div class="field">
                  <label>الجهة المعنية</label>
                  <select id="fb-dept">
                    <option value="الإدارة العليا">الإدارة العليا</option>
                    <option value="التنسيق والتيسير">التنسيق والتيسير</option>
                    <option value="التقييم والمتابعة">التقييم والمتابعة</option>
                    <option value="التصميم">التصميم</option>
                  </select>
                </div>
              </div>
              <div class="field"><label>العنوان *</label><input type="text" id="fb-sub" required /></div>
              <div class="field"><label>التفاصيل *</label><textarea id="fb-det" rows="2" required></textarea></div>
              <label style="display:flex;align-items:center;gap:6px;margin-bottom:10px;"><input type="checkbox" id="fb-anon" /> <span>إرسال كمجهول الهوية تماماً (يُخفى اسمك عن قاعدة البيانات)</span></label>
              <button type="submit" id="btn-fb-send" class="btn btn-emerald">📨 إرسال التذكرة للإدارة العليا</button>
            </form>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">📂 الملفات المؤرشفة في Google Drive</h3><button class="btn btn-outline btn-sm" onclick="PM.pages.drive_complaints.loadDrive(true)">🔄 تحديث</button></div>
          <div id="drv-list-box"><div style="text-align:center;padding:18px;"><span class="spinner"></span></div></div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">📬 سجل الشكاوى والمقترحات (${isF ? 'صندوق الإدارة العليا' : 'تذاكري'})</h3></div>
          <div id="fb-list-box"><div style="text-align:center;padding:18px;"><span class="spinner"></span></div></div>
        </div>
      `;
    },
    onMount() {
      this.loadDrive(false);
      this.loadTickets(false);
    },
    async uploadDrive(e) {
      e.preventDefault();
      const inp = document.getElementById('drv-file');
      const file = inp.files[0];
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) {
        toast('حجم الملف يتجاوز 20 ميجابايت المسموح بها للرفع المباشر.', 'warn');
        return;
      }
      const btn = document.getElementById('btn-drv-up');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ جارٍ الرفع...'; }
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const wsId = document.getElementById('drv-ws').value;
          const w = state.workshops.find(x => x.wsId === wsId);
          await api('uploadFileToDrive', {
            wsId: wsId, wsTitle: w ? w.title : '',
            category: document.getElementById('drv-cat').value,
            fileName: file.name, mimeType: file.type, base64: ev.target.result
          });
          toast('تم رفع الملف وأرشفته في Drive بنجاح ✅', 'ok');
          inp.value = '';
          this.loadDrive(true);
        } catch (err) {
          toast(err.message, 'err');
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = '📤 رفع وأرشفة في Drive'; }
        }
      };
      reader.onerror = () => {
        toast('تعذر قراءة الملف من الجهاز.', 'err');
        if (btn) { btn.disabled = false; btn.textContent = '📤 رفع وأرشفة في Drive'; }
      };
      reader.readAsDataURL(file);
    },
    async loadDrive(force) {
      const box = document.getElementById('drv-list-box'); if (!box) return;
      try {
        driveFiles = await loadModule('DRIVE_ASSETS', force);
        if (!driveFiles.length) { box.innerHTML = '<p class="muted">لا توجد ملفات مرفوعة بعد.</p>'; return; }
        const canDel = ['FOUNDER', 'LEADER', 'ME_LEADER'].includes(state.currentUser.role);
        box.innerHTML = `<div class="table-wrap"><table><thead><tr><th>الملف</th><th>التصنيف</th><th>الورشة</th><th>رُفع بواسطة</th><th>إجراءات</th></tr></thead><tbody>
          ${driveFiles.map(f => `<tr><td><b>${esc(f.fileName)}</b></td><td><span class="badge b-gold">${esc(f.category)}</span></td><td class="mono">${esc(f.wsId || 'عام')}</td><td>${esc(f.uploadedBy)}</td><td>
            <div style="display:flex;gap:5px;"><a href="${esc(f.driveUrl)}" target="_blank" class="btn btn-emerald btn-sm">فتح</a>
            ${canDel ? `<button class="btn btn-danger btn-sm" onclick="PM.pages.drive_complaints.delDrive('${esc(f.assetId)}')">🗑️</button>` : ''}</div>
          </td></tr>`).join('')}
        </tbody></table></div>`;
      } catch (e) { box.innerHTML = `<div class="badge b-err">${esc(e.message)}</div>`; }
    },
    async delDrive(assetId) {
      if (!confirm('حذف الملف ونقله لسلة المهملات؟')) return;
      try {
        await api('deleteDriveAsset', { assetId });
        toast('تم الحذف.', 'info');
        this.loadDrive(true);
      } catch (e) { toast(e.message, 'err'); }
    },
    async submitTicket(e) {
      e.preventDefault();
      const btn = document.getElementById('btn-fb-send');
      if (btn) btn.disabled = true;
      try {
        await api('submitComplaint', {
          category: document.getElementById('fb-cat').value,
          targetDept: document.getElementById('fb-dept').value,
          subject: document.getElementById('fb-sub').value.trim(),
          details: document.getElementById('fb-det').value.trim(),
          isAnonymous: Boolean(document.getElementById('fb-anon').checked)
        });
        toast('تم استلام تذكرتك بسرية تامة ✅', 'ok');
        e.target.reset();
        this.loadTickets(true);
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    },
    async loadTickets(force) {
      const box = document.getElementById('fb-list-box'); if (!box) return;
      try {
        ticketsList = await loadModule('FEEDBACK_COMPLAINTS', force);
        if (!ticketsList.length) { box.innerHTML = '<p class="muted">لا توجد تذاكر مسجلة.</p>'; return; }
        const isF = state.currentUser.role === 'FOUNDER';
        box.innerHTML = `<div class="table-wrap"><table><thead><tr><th>التذكرة</th><th>النوع والجهة</th><th>المرسل</th><th>التفاصيل</th><th>الحالة والرد</th>${isF ? '<th>إجراء</th>' : ''}</tr></thead><tbody>
          ${ticketsList.map(t => `<tr>
            <td class="mono">${esc(t.ticketId)}</td>
            <td><span class="badge b-info">${esc(t.category)}</span><br><span class="muted">${esc(t.targetDept)}</span></td>
            <td>${esc(t.submitterUid === 'ANONYMOUS' ? 'مجهول الهوية 🕵️' : PM.getUserName(t.submitterUid))}</td>
            <td><b>${esc(t.subject)}</b><div class="muted">${esc(t.details)}</div></td>
            <td><span class="badge ${t.status === 'RESOLVED' ? 'b-ok' : 'b-warn'}">${esc(t.status)}</span><div class="muted">${esc(t.resolutionNote || '')}</div></td>
            ${isF ? `<td>
              <div style="display:flex;gap:4px;">
                <button class="btn btn-gold btn-sm" onclick="PM.pages.drive_complaints.resolveModal('${esc(t.ticketId)}')">معالجة</button>
                <button class="btn btn-danger btn-sm" onclick="PM.pages.drive_complaints.delTicket('${esc(t.ticketId)}')">🗑️</button>
              </div>
            </td>` : ''}
          </tr>`).join('')}
        </tbody></table></div>`;
      } catch (e) { box.innerHTML = `<div class="badge b-err">${esc(e.message)}</div>`; }
    },
    resolveModal(id) {
      const note = prompt('اكتب رد الإدارة / قرار المعالجة لإغلاق التذكرة:');
      if (note === null) return;
      api('resolveComplaint', { ticketId: id, status: 'RESOLVED', resolutionNote: note }).then(() => {
        toast('تمت معالجة التذكرة ✅', 'ok');
        this.loadTickets(true);
      }).catch(e => toast(e.message, 'err'));
    },
    async delTicket(id) {
      if (!confirm('حذف التذكرة ' + id + ' نهائياً؟')) return;
      try {
        await api('deleteComplaint', { ticketId: id });
        toast('تم حذف التذكرة.', 'info');
        this.loadTickets(true);
      } catch (e) { toast(e.message, 'err'); }
    }
  });
})();