/**
 * Tour Attendance – tạo Google Sheet cho Trip nhập thủ công.
 *
 * Chạy dưới quyền tài khoản Gmail triển khai script ("Execute as: Me"), nên Sheet nằm trong
 * Drive của tài khoản đó. API (NestJS) gọi bằng POST, ký HMAC-SHA256 bằng khóa chung.
 *
 * Script properties (Project Settings → Script properties):
 *   SECRET     bắt buộc, ≥ 32 ký tự, giống APPS_SCRIPT_SECRET trong .env của API
 *   FOLDER_ID  tùy chọn, id thư mục Drive để chứa các Sheet (mặc định: thư mục gốc My Drive)
 *
 * Hướng dẫn triển khai: README.md cùng thư mục.
 */

var MAX_SKEW_MS = 5 * 60 * 1000;
var MAX_CELLS = 200000;

function doGet() {
  return json_({ ok: true, service: 'tour-trip-sheet', configured: !!getSecret_() });
}

function doPost(e) {
  try {
    var secret = getSecret_();
    if (!secret) return json_({ ok: false, error: 'Chưa đặt Script property SECRET (≥ 32 ký tự)' });

    var envelope = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (typeof envelope.payload !== 'string' || typeof envelope.signature !== 'string') {
      return json_({ ok: false, error: 'Thiếu payload hoặc signature' });
    }
    if (!safeEqual_(sign_(envelope.payload, secret), envelope.signature.toLowerCase())) {
      return json_({ ok: false, error: 'Sai chữ ký – APPS_SCRIPT_SECRET khác Script property SECRET' });
    }

    var req = JSON.parse(envelope.payload);
    if (Math.abs(Date.now() - Number(req.ts)) > MAX_SKEW_MS) {
      return json_({ ok: false, error: 'Request đã hết hạn (lệch giờ quá 5 phút)' });
    }
    if (req.action !== 'createTripSheet') {
      return json_({ ok: false, error: 'action không hỗ trợ: ' + req.action });
    }
    return json_(createTripSheet_(req));
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

/** Tạo Sheet; gọi lại với cùng tripId (nút "Thử lại", mạng gửi lại) trả về Sheet cũ */
function createTripSheet_(req) {
  validate_(req);
  var props = PropertiesService.getScriptProperties();
  var key = 'trip:' + req.tripId;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var existing = props.getProperty(key);
    if (existing) {
      var saved = JSON.parse(existing);
      try {
        if (!DriveApp.getFileById(saved.spreadsheetId).isTrashed()) {
          return { ok: true, spreadsheetId: saved.spreadsheetId, url: saved.url, reused: true };
        }
      } catch (ignored) {
        // File đã bị xóa hẳn → tạo lại
      }
    }

    var ss = SpreadsheetApp.create(req.title);
    var first = ss.getSheets()[0];
    req.tabs.forEach(function (tab, i) {
      var sheet = i === 0 ? first.setName(tab.title) : ss.insertSheet(tab.title, i);
      writeTab_(sheet, tab.values);
    });

    var file = DriveApp.getFileById(ss.getId());
    var folderId = props.getProperty('FOLDER_ID');
    if (folderId) file.moveTo(DriveApp.getFolderById(folderId));

    var warnings = [];
    (req.editors || []).forEach(function (email) {
      try {
        file.addEditor(email);
      } catch (err) {
        warnings.push('Không chia sẻ được cho ' + email);
      }
    });

    var result = { spreadsheetId: ss.getId(), url: ss.getUrl() };
    props.setProperty(key, JSON.stringify(result));
    return { ok: true, spreadsheetId: result.spreadsheetId, url: result.url, warnings: warnings };
  } finally {
    lock.releaseLock();
  }
}

/** Ghi dạng chữ thuần (giống valueInputOption RAW): SĐT giữ số 0 đầu, TRUE/FALSE giữ nguyên */
function writeTab_(sheet, values) {
  if (!values.length) return;
  var width = values.reduce(function (w, row) { return Math.max(w, row.length); }, 1);
  var rows = values.map(function (row) {
    var out = row.map(function (v) { return v === null || v === undefined ? '' : String(v); });
    while (out.length < width) out.push('');
    return out;
  });
  var range = sheet.getRange(1, 1, rows.length, width);
  range.setNumberFormat('@');
  range.setValues(rows);
  sheet.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#eef4ff');
  sheet.setFrozenRows(1);
  sheet.autoResizeColumns(1, width);
}

function validate_(req) {
  if (typeof req.tripId !== 'string' || !/^[\w-]{1,64}$/.test(req.tripId)) throw new Error('tripId không hợp lệ');
  if (typeof req.title !== 'string' || !req.title.trim() || req.title.length > 200) throw new Error('title không hợp lệ');
  if (!Array.isArray(req.tabs) || req.tabs.length === 0 || req.tabs.length > 10) throw new Error('tabs không hợp lệ');
  var cells = 0;
  req.tabs.forEach(function (tab) {
    if (typeof tab.title !== 'string' || !tab.title.trim() || !Array.isArray(tab.values)) throw new Error('tab không hợp lệ');
    tab.values.forEach(function (row) {
      if (!Array.isArray(row)) throw new Error('Dòng trong tab ' + tab.title + ' không hợp lệ');
      cells += row.length;
    });
  });
  if (cells > MAX_CELLS) throw new Error('Quá nhiều ô (' + cells + ')');
  if (req.editors && !Array.isArray(req.editors)) throw new Error('editors không hợp lệ');
}

function getSecret_() {
  var secret = PropertiesService.getScriptProperties().getProperty('SECRET') || '';
  return secret.length >= 32 ? secret : '';
}

function sign_(payload, secret) {
  var bytes = Utilities.computeHmacSha256Signature(payload, secret, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Chạy tay một lần trong editor để cấp quyền Drive / Sheets cho script */
function authorize() {
  DriveApp.getRootFolder();
  SpreadsheetApp.getActive();
  Logger.log('Đã cấp quyền. SECRET hợp lệ: ' + !!getSecret_());
}
