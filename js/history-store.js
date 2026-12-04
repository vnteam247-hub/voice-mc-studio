/**
 * Lưu trữ và truy xuất lịch sử luyện tập:
 * - Lưu cục bộ trên trình duyệt (localStorage) kèm tìm kiếm/lọc & nạp lại lượt cũ
 * - Đồng bộ file âm thanh lên Google Drive và ghi log 1 dòng vào Google Sheets
 */
const HistoryStore = (() => {
  function loadSettings() {
    try {
      const raw = localStorage.getItem(APP_CONFIG.storageKeys.settings);
      const parsed = raw ? JSON.parse(raw) : {};
      return { ...APP_CONFIG.defaults, ...parsed };
    } catch (_) {
      return { ...APP_CONFIG.defaults };
    }
  }

  function saveSettings(partialSettings) {
    const current = loadSettings();
    const merged = { ...current, ...partialSettings };
    try {
      localStorage.setItem(APP_CONFIG.storageKeys.settings, JSON.stringify(merged));
    } catch (_) {
      // Bỏ qua nếu bộ nhớ trình duyệt hạn chế
    }
    return merged;
  }

  function getAllSessions() {
    try {
      const raw = localStorage.getItem(APP_CONFIG.storageKeys.history);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function saveSessionLocally(record) {
    const existing = getAllSessions();
    // Không lưu chuỗi audioBase64 khổng lồ vào localStorage để tránh đầy bộ nhớ; giữ metadata & đánh giá
    const lightweightRecord = { ...record, audioBase64: '' };
    const updated = [lightweightRecord, ...existing].slice(0, 100);
    try {
      localStorage.setItem(APP_CONFIG.storageKeys.history, JSON.stringify(updated));
    } catch (_) {
      // Nếu đầy localStorage, giữ 30 bản ghi gần nhất
      localStorage.setItem(APP_CONFIG.storageKeys.history, JSON.stringify(updated.slice(0, 30)));
    }
    return updated;
  }

  function clearLocalHistory() {
    localStorage.removeItem(APP_CONFIG.storageKeys.history);
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      if (!blob) {
        resolve('');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Không đọc được dữ liệu file ghi âm để gửi lên Drive.'));
      reader.readAsDataURL(blob);
    });
  }

  function buildPayload(record, audioBlob) {
    const inputSummary = [
      `Tiêu đề: ${record.docTitle || 'Chưa đặt tên'}`,
      `Nguồn: ${record.sourceType || 'text'}`,
      record.inputMeta?.context ? `Ngữ cảnh: ${record.inputMeta.context}` : '',
      record.inputMeta?.style ? `Kiểu: ${record.inputMeta.style}` : '',
      record.inputMeta?.purpose ? `Mục đích: ${record.inputMeta.purpose}` : '',
      record.inputMeta?.notes ? `Lưu ý: ${record.inputMeta.notes}` : ''
    ]
      .filter(Boolean)
      .join(' | ');

    const wordAndWpmSummary = `${record.totalWords || 0} từ | ${record.wpm || 0} từ/phút`;

    const resultSummary = `Độ khớp: ${record.accuracyPct ?? 0}% | Đỏ: ${record.redCount ?? 0} từ | Vàng: ${record.yellowCount ?? 0} từ`;

    const mcEvaluationSummary = [
      `Điểm MC/Ngữ điệu: ${record.mcToneScore ?? '--'}`,
      `Cao độ: ${record.pitchRangeText || '--'} (${record.pitchVariationText || ''})`,
      record.strengths?.length ? `Điểm mạnh: ${record.strengths.join('; ')}` : '',
      record.improvements?.length ? `Cần sửa: ${record.improvements.join('; ')}` : ''
    ]
      .filter(Boolean)
      .join(' | ');

    return {
      sessionId: record.sessionId,
      executedAt: record.executedAt,
      durationSec: record.durationSec || 0,
      inputSummary,
      wordAndWpmSummary,
      resultSummary,
      mcEvaluationSummary,
      mimeType: record.mimeType || 'audio/webm',
      audioBase64: ''
    };
  }

  async function syncToGoogleDrive(record, audioBlob, appsScriptUrl) {
    if (!appsScriptUrl) {
      throw new Error('Chưa cấu hình Google Apps Script Web App URL.');
    }

    const payload = buildPayload(record, audioBlob);
    if (audioBlob) {
      payload.audioBase64 = await blobToBase64(audioBlob);
    }

    const res = await fetch(appsScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      throw new Error(`Lỗi gửi dữ liệu tới Google Apps Script (${res.status}).`);
    }

    const data = await res.json();
    if (!data.ok) {
      throw new Error(data.error || 'Google Apps Script báo lỗi khi lưu Drive/Sheets.');
    }

    return data;
  }

  function renderHistoryList(containerEl, records, filterText = '', onSelectRecord = null) {
    if (!containerEl) return;

    const q = (filterText || '').trim().toLowerCase();
    const filtered = q
      ? records.filter((item) => {
          const hay = [
            item.docTitle,
            item.executedAt,
            item.inputMeta?.context,
            item.inputMeta?.style,
            item.wpm,
            item.accuracyPct,
            item.pitchRangeText
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : records;

    if (!filtered.length) {
      containerEl.innerHTML = '<p class="placeholder-text">Không tìm thấy lượt luyện tập phù hợp.</p>';
      return;
    }

    containerEl.innerHTML = '';

    filtered.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'history-item';

      const info = document.createElement('div');
      const titleDiv = document.createElement('div');
      titleDiv.className = 'history-item-title';
      titleDiv.textContent = `${item.docTitle || 'Bài luyện đọc'} · ${item.executedAt || ''}`;

      const metaDiv = document.createElement('div');
      metaDiv.className = 'history-item-meta';
      metaDiv.textContent = [
        `Thời lượng: ${item.durationSec || 0}s`,
        `Tốc độ: ${item.wpm || 0} từ/phút`,
        `Độ khớp: ${item.accuracyPct ?? 0}% (Đỏ: ${item.redCount ?? 0}, Vàng: ${item.yellowCount ?? 0})`,
        `MC/Cao độ: ${item.mcToneScore ?? '--'} · ${item.pitchRangeText || '--'} (${item.pitchVariationText || ''})`
      ].join(' | ');

      info.appendChild(titleDiv);
      info.appendChild(metaDiv);

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'btn btn-outline btn-sm';
      actionBtn.textContent = 'Xem lại bài & đánh giá';
      actionBtn.addEventListener('click', () => {
        if (typeof onSelectRecord === 'function') {
          onSelectRecord(item);
        }
      });

      row.appendChild(info);
      row.appendChild(actionBtn);
      containerEl.appendChild(row);
    });
  }

  return {
    loadSettings,
    saveSettings,
    getAllSessions,
    saveSessionLocally,
    clearLocalHistory,
    syncToGoogleDrive,
    renderHistoryList
  };
})();
