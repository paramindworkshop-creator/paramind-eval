openRelayCodeModal() {
      const code = `function doPost(e) {\n  try {\n    var d = JSON.parse(e.postData.contents || '{}');\n    var acc = Session.getActiveUser().getEmail() || 'BACKUP_GMAIL';\n    var left = MailApp.getRemainingDailyQuota();\n    if (d.action === 'checkQuota') return ContentService.createTextOutput(JSON.stringify({ ok: true, quota: left, account: acc })).setMimeType(ContentService.MimeType.JSON);\n    if (left <= 1) return ContentService.createTextOutput(JSON.stringify({ ok: false, quotaExceeded: true, error: 'انتهى الحد اليومي' })).setMimeType(ContentService.MimeType.JSON);\n    MailApp.sendEmail({ to: d.to, name: d.senderName || 'مبادرة PARAMIND', subject: d.subject, body: d.plainBody || '', htmlBody: d.htmlBody });\n    return ContentService.createTextOutput(JSON.stringify({ ok: true, account: acc, remaining: MailApp.getRemainingDailyQuota() })).setMimeType(ContentService.MimeType.JSON);\n  } catch (err) {\n    var msg = String(err);\n    var q = msg.toLowerCase().indexOf('limit') !== -1 || msg.toLowerCase().indexOf('quota') !== -1;\n    return ContentService.createTextOutput(JSON.stringify({ ok: false, quotaExceeded: q, error: msg })).setMimeType(ContentService.MimeType.JSON);\n  }\n}`;
      this._relayCode = code;
      PM.openModal(`
        <h3 class="card-title">🔗 كود ربط حساب Gmail احتياطي للإرسال</h3>
        <p class="muted">انشره في حساب Gmail الاحتياطي كـ Web App (Execute as: Me, Anyone) والصق رابط /exec في "إضافة حساب احتياطي".</p>
        <pre dir="ltr" style="background:#0b0416;padding:12px;border-radius:10px;font-size:11.5px;overflow:auto;color:#6ee7b7;">${esc(code)}</pre>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button class="btn btn-gold" onclick="navigator.clipboard.writeText(PM.pages.invites._relayCode);PM.toast('تم نسخ الكود ✅','ok')">📋 نسخ الكود</button>
          <button class="btn btn-outline" onclick="PM.closeModal()">إغلاق</button>
        </div>
      `);
    },