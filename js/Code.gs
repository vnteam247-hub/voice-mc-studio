/**
 * Google Apps Script cầu nối cho website Luyện Giọng & MC:
 * - doGet(?url=...): lấy nội dung chữ từ đường link để tránh lỗi CORS phía trình duyệt
 * - doPost(...): lưu file âm thanh vào Google Drive và ghi 1 dòng lịch sử vào Google Sheets
 */
const BRIDGE_CONFIG = {
  DRIVE_FOLDER_ID: 'DIEN_FOLDER_ID_CUA_BAN',
  SHEET_ID: 'DIEN_SPREADSHEET_ID_CUA_BAN',
  SHEET_NAME: 'History'
};

function doGet(e) {
  try {
    const targetUrl = e && e.parameter ? String(e.parameter.url || '').trim() : '';
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
      return jsonOut({ ok: false, error: 'Đường dẫn URL không hợp lệ.' });
    }

    const response = UrlFetchApp.fetch(targetUrl, {
      muteHttpExceptions: true,
      followRedirects: true
    });

    const html = response.getContentText();
    const cleanedText = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanedText) {
      return jsonOut({ ok: false, error: 'Trang đích không có văn bản đọc được.' });
    }

    return jsonOut({
      ok: true,
      text: cleanedText.slice(0, 15000)
    });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  }
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const data = JSON.parse(rawBody);
    let audioUrl = '';

    if (data.audioBase64) {
      const folder = DriveApp.getFolderById(BRIDGE_CONFIG.DRIVE_FOLDER_ID);
      const mimeType = data.mimeType || 'audio/webm';
      const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
      const safeId = String(data.sessionId || Date.now()).replace(/[^0-9A-Za-z_-]/g, '_');
      const fileName = `${safeId}_voice_mc.${ext}`;
      const decodedBytes = Utilities.base64Decode(data.audioBase64);
      const blob = Utilities.newBlob(decodedBytes, mimeType, fileName);
      const createdFile = folder.createFile(blob);
      audioUrl = createdFile.getUrl();
    }

    const ss = SpreadsheetApp.openById(BRIDGE_CONFIG.SHEET_ID);
    const sheet = ss.getSheetByName(BRIDGE_CONFIG.SHEET_NAME) || ss.getSheets()[0];

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        'Session_ID',
        'Thoi_Gian_Thuc_Hien',
        'Thoi_Luong_Giay',
        'Du_Lieu_Dau_Vao',
        'So_Tu_Va_WPM',
        'Ket_Qua_Lam',
        'Danh_Gia_MC',
        'Link_File_Audio_Drive'
      ]);
    }

    sheet.appendRow([
      data.sessionId || '',
      data.executedAt || new Date().toLocaleString('vi-VN'),
      Number(data.durationSec) || 0,
      data.inputSummary || '',
      data.wordAndWpmSummary || '',
      data.resultSummary || '',
      data.mcEvaluationSummary || '',
      audioUrl
    ]);

    return jsonOut({
      ok: true,
      audioUrl: audioUrl
    });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  }
}

function jsonOut(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
