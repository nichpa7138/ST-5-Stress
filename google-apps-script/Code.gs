/**
 * Google Apps Script (Code.gs) สำหรับระบบประเมินตนเองเพื่อวัดระดับความสุขและความเครียด (ST-5)
 * Google Sheet ID: 18sqvajQhwu2UuF0HZewAdsveTLzJ280yDryJ9bKUsOM
 *
 * วิธี Deploy:
 * 1. เปิด Google Sheet -> ส่วนขยาย (Extensions) -> Apps Script
 * 2. วางโค้ดนี้ทั้งหมดลงในไฟล์ Code.gs แล้วกดบันทึก
 * 3. กด "ทำให้ใช้งานได้" (Deploy) -> "การทำให้ใช้งานได้รายการใหม่" (New deployment)
 * 4. เลือกประเภท: เว็บแอป (Web app)
 *    - ดำเนินการในชื่อ (Execute as): ฉัน (Me)
 *    - ผู้ที่มีสิทธิ์เข้าถึง (Who has access): ทุกคน (Anyone)
 * 5. คัดลอก URL ของเว็บแอป (ลงท้ายด้วย /exec) ไปตั้งค่าใน Vercel Environment Variable ชื่อ APPS_SCRIPT_URL
 */

var SPREADSHEET_ID = '18sqvajQhwu2UuF0HZewAdsveTLzJ280yDryJ9bKUsOM';
var MEMBER_SHEET_NAME = 'MEMBER';
var ASSESSMENT_SHEET_NAME = 'ASSESSMENT_LOG';

var MEMBER_HEADERS = ['st_id', 'prefix', 'name', 'lname', 'dob', 'email', 'course'];
var ASSESSMENT_HEADERS = [
  'log_id',
  'st_id',
  'date_time',
  'q1',
  'q2',
  'q3',
  'q4',
  'q5',
  'total_score',
  'result_text',
];

function getSpreadsheet_() {
  try {
    var active = SpreadsheetApp.getActiveSpreadsheet();
    if (active && active.getId() === SPREADSHEET_ID) {
      return active;
    }
  } catch (e) {}
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function getOrCreateSheet_(ss, sheetName, headers) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
  }
  return sheet;
}

function jsonOutput_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function interpretStress_(totalScore) {
  if (totalScore <= 4) return 'ความเครียดน้อย';
  if (totalScore <= 7) return 'ความเครียดปานกลาง';
  if (totalScore <= 9) return 'ความเครียดมาก';
  return 'ความเครียดมากที่สุด';
}

function doGet(e) {
  try {
    var ss = getSpreadsheet_();
    var memberSheet = getOrCreateSheet_(ss, MEMBER_SHEET_NAME, MEMBER_HEADERS);
    var logSheet = getOrCreateSheet_(ss, ASSESSMENT_SHEET_NAME, ASSESSMENT_HEADERS);

    var memberValues = memberSheet.getDataRange().getDisplayValues();
    var members = [];
    for (var i = 1; i < memberValues.length; i++) {
      var row = memberValues[i];
      var stId = String(row[0] || '').trim();
      if (!stId) continue;
      var dob = String(row[4] || '').trim();
      if (/^\d{7}$/.test(dob)) dob = '0' + dob;
      members.push({
        st_id: stId,
        prefix: String(row[1] || '').trim(),
        name: String(row[2] || '').trim(),
        lname: String(row[3] || '').trim(),
        dob: dob,
        email: String(row[5] || '').trim(),
        course: String(row[6] || '').trim(),
      });
    }

    var logValues = logSheet.getDataRange().getDisplayValues();
    var assessmentLogs = [];
    for (var j = 1; j < logValues.length; j++) {
      var lrow = logValues[j];
      var logStId = String(lrow[1] || '').trim();
      if (!logStId) continue;
      var q1 = Number(lrow[3] || 0);
      var q2 = Number(lrow[4] || 0);
      var q3 = Number(lrow[5] || 0);
      var q4 = Number(lrow[6] || 0);
      var q5 = Number(lrow[7] || 0);
      var totalScore = lrow[8] !== '' ? Number(lrow[8]) : q1 + q2 + q3 + q4 + q5;
      assessmentLogs.push({
        log_id: String(lrow[0] || '').trim(),
        st_id: logStId,
        date_time: String(lrow[2] || '').trim(),
        q1: q1,
        q2: q2,
        q3: q3,
        q4: q4,
        q5: q5,
        total_score: totalScore,
        result_text: String(lrow[9] || '').trim() || interpretStress_(totalScore),
      });
    }

    return jsonOutput_({
      status: 'ok',
      members: members,
      assessmentLogs: assessmentLogs,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return jsonOutput_({
      status: 'error',
      message: err && err.message ? err.message : 'ไม่สามารถอ่านข้อมูล Google Sheets ได้',
    });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);
    var action = body.action;
    var data = body.data || {};
    var ss = getSpreadsheet_();

    if (action === 'register_member') {
      var memberSheet = getOrCreateSheet_(ss, MEMBER_SHEET_NAME, MEMBER_HEADERS);
      var stId = String(data.st_id || '').trim();
      var prefix = String(data.prefix || '').trim();
      var name = String(data.name || '').trim();
      var lname = String(data.lname || '').trim();
      var dob = String(data.dob || '').trim();
      var email = String(data.email || '').trim();
      var course = String(data.course || '').trim();

      if (!stId || !name || !lname || !/^\d{8}$/.test(dob)) {
        return jsonOutput_({
          status: 'error',
          message: 'ข้อมูลสมาชิกไม่ครบถ้วน หรือรูปแบบวันเดือนปีเกิดไม่ถูกต้อง (ต้องเป็นตัวเลข 8 หลัก ววดดปปปป)',
        });
      }

      var existingRows = memberSheet.getDataRange().getDisplayValues();
      for (var i = 1; i < existingRows.length; i++) {
        if (String(existingRows[i][0] || '').trim() === stId) {
          return jsonOutput_({
            status: 'error',
            message: 'รหัสนักศึกษา "' + stId + '" มีอยู่ในระบบแล้ว ห้ามซ้ำ',
          });
        }
      }

      var nextRow = memberSheet.getLastRow() + 1;
      var range = memberSheet.getRange(nextRow, 1, 1, 7);
      range.setNumberFormats([['@', '@', '@', '@', '@', '@', '@']]);
      range.setValues([[stId, prefix, name, lname, dob, email, course]]);

      return jsonOutput_({
        status: 'ok',
        message: 'ลงทะเบียนสมาชิกสำเร็จ',
      });
    }

    if (action === 'save_assessment') {
      var logSheet = getOrCreateSheet_(ss, ASSESSMENT_SHEET_NAME, ASSESSMENT_HEADERS);
      var logId = String(data.log_id || '').trim() || 'ST5-' + new Date().getTime();
      var logStId = String(data.st_id || '').trim();
      var dateTime = String(data.date_time || '').trim();
      var q1 = Number(data.q1 || 0);
      var q2 = Number(data.q2 || 0);
      var q3 = Number(data.q3 || 0);
      var q4 = Number(data.q4 || 0);
      var q5 = Number(data.q5 || 0);
      var totalScore = q1 + q2 + q3 + q4 + q5;
      var resultText = String(data.result_text || '').trim() || interpretStress_(totalScore);

      if (!logStId) {
        return jsonOutput_({
          status: 'error',
          message: 'ไม่พบรหัสนักศึกษาสำหรับบันทึกแบบประเมิน',
        });
      }

      var nextLogRow = logSheet.getLastRow() + 1;
      logSheet.getRange(nextLogRow, 1, 1, 3).setNumberFormats([['@', '@', '@']]);
      logSheet
        .getRange(nextLogRow, 1, 1, 10)
        .setValues([[logId, logStId, dateTime, q1, q2, q3, q4, q5, totalScore, resultText]]);

      return jsonOutput_({
        status: 'ok',
        message: 'บันทึกผลการประเมินสำเร็จ',
      });
    }

    return jsonOutput_({
      status: 'error',
      message: 'ไม่รองรับคำสั่ง: ' + action,
    });
  } catch (err) {
    return jsonOutput_({
      status: 'error',
      message: err && err.message ? err.message : 'เกิดข้อผิดพลาดใน Google Apps Script',
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {}
  }
}
