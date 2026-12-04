/**
 * Điều phối toàn bộ ứng dụng Luyện Giọng, Phát Âm L/N & MC trên trình duyệt.
 */
(() => {
  const state = {
    settings: HistoryStore.loadSettings(),
    docModel: { sentences: [], words: [], totalWords: 0 },
    docTitle: 'Chưa có bài đọc',
    sourceType: 'builder',
    inputMeta: {},
    rawText: '',

    isRecording: false,
    isPaused: false,
    elapsedSec: 0,
    timerId: null,
    activeWordIndex: -1,
    activeSentenceIndex: -1,

    lastRecordingBlob: null,
    lastRecordingMimeType: 'audio/webm',
    lastSessionRecord: null
  };

  const els = {};

  function cacheElements() {
    const ids = [
      'micStatusBadge',
      'driveStatusBadge',
      'timerDisplay',
      'toggleSettingsBtn',
      'settingsPanel',
      'appsScriptUrlInput',
      'aiApiKeyInput',
      'gradingModeSelect',
      'autoSaveDriveCheckbox',
      'saveSettingsBtn',
      'generateTextBtn',
      'pasteTitleInput',
      'pasteTextarea',
      'applyPasteBtn',
      'docxFileInput',
      'articleUrlInput',
      'fetchUrlBtn',
      'fontFamilySelect',
      'fontSizeRange',
      'fontSizeValue',
      'fontStyleSelect',
      'highlightLNCheckbox',
      'showPauseMarksCheckbox',
      'autoScrollFallbackCheckbox',
      'startRecordBtn',
      'pauseRecordBtn',
      'stopGradeBtn',
      'prevSentenceBtn',
      'nextSentenceBtn',
      'saveDriveBtn',
      'docTitleDisplay',
      'wordCountBadge',
      'teleprompterBox',
      'wordInspector',
      'inspectorContent',
      'pitchRangeMetric',
      'pitchVariationMetric',
      'wpmMetric',
      'pitchCanvas',
      'playbackAudio',
      'accuracyScoreText',
      'mcToneScoreText',
      'avgWpmScoreText',
      'mcFeedbackBox',
      'historyFilterInput',
      'clearHistoryBtn',
      'historyListContainer'
    ];

    ids.forEach((id) => {
      els[id] = document.getElementById(id);
    });
  }

  function formatSeconds(sec) {
    const total = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function syncSettingsToUI() {
    const s = state.settings;
    if (els.appsScriptUrlInput) els.appsScriptUrlInput.value = s.appsScriptUrl || '';
    if (els.aiApiKeyInput) els.aiApiKeyInput.value = s.aiApiKey || '';
    if (els.gradingModeSelect) els.gradingModeSelect.value = s.gradingMode || 'auto';
    if (els.autoSaveDriveCheckbox) els.autoSaveDriveCheckbox.checked = Boolean(s.autoSaveDrive);

    if (els.fontFamilySelect) els.fontFamilySelect.value = s.fontFamily;
    if (els.fontSizeRange) els.fontSizeRange.value = String(s.fontSize);
    if (els.fontSizeValue) els.fontSizeValue.textContent = `${s.fontSize}px`;
    if (els.fontStyleSelect) els.fontStyleSelect.value = s.fontStyle;

    if (els.highlightLNCheckbox) els.highlightLNCheckbox.checked = Boolean(s.highlightLN);
    if (els.showPauseMarksCheckbox) els.showPauseMarksCheckbox.checked = Boolean(s.showPauseMarks);
    if (els.autoScrollFallbackCheckbox) els.autoScrollFallbackCheckbox.checked = Boolean(s.autoScrollFallback);

    updateDriveBadge();
    TextFormatter.applyTypography(els.teleprompterBox, s);
  }

  function updateDriveBadge(customText = '', customClass = '') {
    if (!els.driveStatusBadge) return;
    if (customText) {
      els.driveStatusBadge.textContent = customText;
      els.driveStatusBadge.className = `badge ${customClass || 'badge-neutral'}`;
      return;
    }
    if (state.settings.appsScriptUrl) {
      els.driveStatusBadge.textContent = 'Drive: Đã cấu hình';
      els.driveStatusBadge.className = 'badge badge-ok';
    } else {
      els.driveStatusBadge.textContent = 'Drive: Chưa nối';
      els.driveStatusBadge.className = 'badge badge-neutral';
    }
  }

  function updateMicBadge(mode) {
    if (!els.micStatusBadge) return;
    if (mode === 'recording') {
      els.micStatusBadge.textContent = 'Micro: Đang ghi âm';
      els.micStatusBadge.className = 'badge badge-warn';
    } else if (mode === 'paused') {
      els.micStatusBadge.textContent = 'Micro: Tạm dừng';
      els.micStatusBadge.className = 'badge badge-neutral';
    } else {
      els.micStatusBadge.textContent = 'Micro: Sẵn sàng';
      els.micStatusBadge.className = 'badge badge-ok';
    }
  }

  function renderCurrentTeleprompter() {
    TextFormatter.applyTypography(els.teleprompterBox, state.settings);
    TextFormatter.renderTeleprompter(
      els.teleprompterBox,
      state.docModel,
      {
        highlightLN: state.settings.highlightLN,
        showPauseMarks: state.settings.showPauseMarks
      },
      {
        activeWordIndex: state.activeWordIndex,
        activeSentenceIndex: state.activeSentenceIndex
      }
    );
  }

  function loadDocument({ title, text, sourceType, inputMeta = {} }) {
    state.docTitle = title || 'Bài luyện đọc';
    state.rawText = text || '';
    state.sourceType = sourceType || 'text';
    state.inputMeta = inputMeta;
    state.docModel = TextFormatter.parseDocument(state.rawText);
    state.activeWordIndex = -1;
    state.activeSentenceIndex = -1;
    state.lastSessionRecord = null;
    state.lastRecordingBlob = null;

    if (els.docTitleDisplay) els.docTitleDisplay.textContent = state.docTitle;
    if (els.wordCountBadge) els.wordCountBadge.textContent = `${state.docModel.totalWords} từ`;
    if (els.saveDriveBtn) els.saveDriveBtn.disabled = true;
    if (els.wordInspector) els.wordInspector.classList.add('hidden');

    renderCurrentTeleprompter();
  }

  function startTimer() {
    stopTimer();
    state.timerId = setInterval(() => {
      if (!state.isPaused) {
        state.elapsedSec += 1;
        if (els.timerDisplay) {
          els.timerDisplay.textContent = formatSeconds(state.elapsedSec);
        }
        const liveWpm = state.elapsedSec > 0 && state.activeWordIndex >= 0
          ? Math.round(((state.activeWordIndex + 1) / state.elapsedSec) * 60)
          : 0;
        if (els.wpmMetric) {
          els.wpmMetric.textContent = `${liveWpm} từ/phút`;
        }
      }
    }, 1000);
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function setRecordingButtons(phase) {
    // phase: 'idle' | 'recording' | 'paused'
    if (els.startRecordBtn) els.startRecordBtn.disabled = phase !== 'idle';
    if (els.pauseRecordBtn) {
      els.pauseRecordBtn.disabled = phase === 'idle';
      els.pauseRecordBtn.textContent = phase === 'paused' ? 'Tiếp tục' : 'Tạm dừng';
    }
    if (els.stopGradeBtn) els.stopGradeBtn.disabled = phase === 'idle';
  }

  async function handleStartRecording() {
    if (!state.docModel.words.length) {
      alert('Vui lòng nạp hoặc tạo văn bản luyện đọc trước khi bắt đầu.');
      return;
    }

    try {
      state.elapsedSec = 0;
      state.isRecording = true;
      state.isPaused = false;
      if (els.timerDisplay) els.timerDisplay.textContent = '00:00';
      if (els.saveDriveBtn) els.saveDriveBtn.disabled = true;

      // Xóa đánh dấu lỗi cũ trước khi đọc lượt mới
      state.docModel.words.forEach((w) => {
        w.status = 'normal';
        w.note = '';
      });

      setRecordingButtons('recording');
      updateMicBadge('recording');
      startTimer();

      await RecorderPitch.start(els.pitchCanvas, (recStatus) => {
        if (recStatus === 'recording') updateMicBadge('recording');
        else if (recStatus === 'paused') updateMicBadge('paused');
        else updateMicBadge('idle');
      });

      TeleprompterGrader.start(
        state.docModel,
        {
          autoScrollFallback: state.settings.autoScrollFallback,
          fallbackScrollWpm: state.settings.fallbackScrollWpm
        },
        ({ activeWordIndex, activeSentenceIndex }) => {
          state.activeWordIndex = activeWordIndex;
          state.activeSentenceIndex = activeSentenceIndex;
          renderCurrentTeleprompter();
        }
      );
    } catch (err) {
      state.isRecording = false;
      state.isPaused = false;
      stopTimer();
      setRecordingButtons('idle');
      updateMicBadge('idle');
      alert(err.message || 'Không thể truy cập micro.');
    }
  }

  function handlePauseResume() {
    if (!state.isRecording) return;

    if (!state.isPaused) {
      state.isPaused = true;
      RecorderPitch.pause();
      TeleprompterGrader.pause();
      setRecordingButtons('paused');
      updateMicBadge('paused');
    } else {
      state.isPaused = false;
      RecorderPitch.resume({
        autoScrollFallback: state.settings.autoScrollFallback,
        fallbackScrollWpm: state.settings.fallbackScrollWpm
      });
      TeleprompterGrader.resume({
        autoScrollFallback: state.settings.autoScrollFallback,
        fallbackScrollWpm: state.settings.fallbackScrollWpm
      });
      setRecordingButtons('recording');
      updateMicBadge('recording');
    }
  }

  async function handleStopAndGrade() {
    if (!state.isRecording) return;

    state.isRecording = false;
    state.isPaused = false;
    stopTimer();
    setRecordingButtons('idle');
    updateMicBadge('idle');

    const speechResult = TeleprompterGrader.stop();
    const recResult = await RecorderPitch.stop();

    state.lastRecordingBlob = recResult.blob;
    state.lastRecordingMimeType = recResult.mimeType;

    if (els.playbackAudio && recResult.audioUrl) {
      els.playbackAudio.src = recResult.audioUrl;
    }

    const durationSec = Math.max(1, state.elapsedSec);
    const pitchSummary = RecorderPitch.summarizePitch(
      recResult.pitchMetrics,
      state.settings.minHealthyPitchSpreadHz
    );

    if (els.pitchRangeMetric) els.pitchRangeMetric.textContent = pitchSummary.rangeText;
    if (els.pitchVariationMetric) els.pitchVariationMetric.textContent = pitchSummary.variationText;
    if (els.wpmMetric) els.wpmMetric.textContent = `${speechResult.spokenWords.length ? Math.round((speechResult.spokenWords.length / durationSec) * 60) : Math.round((Math.min(state.docModel.totalWords, (durationSec / 60) * state.settings.fallbackScrollWpm) / durationSec) * 60)} từ/phút`;

    // 1. Chấm nhanh trên trình duyệt
    let localGrade = TeleprompterGrader.gradeLocally(
      state.docModel,
      durationSec,
      speechResult.spokenWords,
      pitchSummary,
      state.settings
    );

    let finalMcScore = localGrade.mcToneScore;
    let finalStrengths = [...localGrade.strengths];
    let finalImprovements = [...localGrade.improvements];
    let finalRedCount = localGrade.redCount;
    let finalYellowCount = localGrade.yellowCount;
    let aiUsedNote = 'Chấm trực tiếp trên trình duyệt.';

    // 2. Chấm sâu qua AI nếu được bật và có API Key
    const mode = state.settings.gradingMode || 'auto';
    const apiKey = (state.settings.aiApiKey || '').trim();
    const shouldCallAi = (mode === 'ai' || mode === 'auto') && Boolean(apiKey) && Boolean(recResult.blob);

    if (shouldCallAi) {
      if (els.mcFeedbackBox) {
        els.mcFeedbackBox.innerHTML = '<p class="placeholder-text">Đang phân tích sâu phát âm L/N, trọng âm và ngữ điệu MC bằng AI...</p>';
      }
      try {
        const aiResult = await AiMcGrader.gradeWithAudio(
          state.docModel,
          recResult.blob,
          recResult.mimeType,
          apiKey,
          { wpm: localGrade.wpm, pitchSummary }
        );
        const countsAfterAi = AiMcGrader.applyAiMarksToDoc(state.docModel, aiResult.wordMarks);
        finalRedCount = countsAfterAi.redCount;
        finalYellowCount = countsAfterAi.yellowCount;
        if (typeof aiResult.mcToneScore === 'number') {
          finalMcScore = aiResult.mcToneScore;
        }
        if (aiResult.strengths.length) finalStrengths = aiResult.strengths;
        if (aiResult.improvements.length) finalImprovements = aiResult.improvements;
        aiUsedNote = 'Đã kết hợp chấm sâu bằng AI (L/N, trọng âm, ngữ điệu MC).';
      } catch (err) {
        aiUsedNote = `Chấm trên trình duyệt (chưa gọi được AI: ${err.message}).`;
      }
    }

    renderCurrentTeleprompter();

    if (els.accuracyScoreText) els.accuracyScoreText.textContent = `${localGrade.accuracyPct}%`;
    if (els.mcToneScoreText) els.mcToneScoreText.textContent = `${finalMcScore}/100`;
    if (els.avgWpmScoreText) els.avgWpmScoreText.textContent = `${localGrade.wpm} từ/phút`;

    renderMcFeedback({
      aiUsedNote,
      pitchSummary,
      wpm: localGrade.wpm,
      durationSec,
      strengths: finalStrengths,
      improvements: finalImprovements
    });

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const sessionId = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

    const sessionRecord = {
      sessionId,
      executedAt: now.toLocaleString('vi-VN'),
      durationSec,
      docTitle: state.docTitle,
      rawText: state.rawText,
      sourceType: state.sourceType,
      inputMeta: state.inputMeta,
      totalWords: state.docModel.totalWords,
      wpm: localGrade.wpm,
      accuracyPct: localGrade.accuracyPct,
      redCount: finalRedCount,
      yellowCount: finalYellowCount,
      mcToneScore: finalMcScore,
      pitchRangeText: pitchSummary.rangeText,
      pitchVariationText: pitchSummary.variationText,
      strengths: finalStrengths,
      improvements: finalImprovements,
      mimeType: recResult.mimeType
    };

    state.lastSessionRecord = sessionRecord;
    const updatedHistory = HistoryStore.saveSessionLocally(sessionRecord);
    refreshHistoryUI(updatedHistory);

    if (els.saveDriveBtn) {
      els.saveDriveBtn.disabled = !state.settings.appsScriptUrl;
    }

    if (state.settings.autoSaveDrive && state.settings.appsScriptUrl) {
      await handleSyncDrive(sessionRecord, state.lastRecordingBlob);
    }
  }

  function renderMcFeedback(info) {
    if (!els.mcFeedbackBox) return;
    const strengthsHtml = (info.strengths || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');
    const improvementsHtml = (info.improvements || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');

    els.mcFeedbackBox.innerHTML = `
      <div><strong>Chế độ đánh giá:</strong> ${escapeHtml(info.aiUsedNote || '')}</div>
      <div style="margin-top:6px;"><strong>Cao độ &amp; Ngữ điệu:</strong> ${escapeHtml(info.pitchSummary?.rangeText || '--')} · ${escapeHtml(info.pitchSummary?.variationText || '')} — ${escapeHtml(info.pitchSummary?.note || '')}</div>
      <div style="margin-top:8px;">
        <strong>Điểm mạnh:</strong>
        <ul>${strengthsHtml || '<li>Hoàn thành lượt đọc.</li>'}</ul>
      </div>
      <div style="margin-top:8px;">
        <strong>Gợi ý cải thiện (MC / Phát âm):</strong>
        <ul>${improvementsHtml || '<li>Tiếp tục duy trì luyện tập đều đặn.</li>'}</ul>
      </div>
    `;
  }

  async function handleSyncDrive(record = state.lastSessionRecord, blob = state.lastRecordingBlob) {
    if (!record) return;
    if (!state.settings.appsScriptUrl) {
      alert('Vui lòng cấu hình Google Apps Script Web App URL trước khi lưu lên Drive.');
      return;
    }

    updateDriveBadge('Drive: Đang lưu...', 'badge-warn');
    try {
      const res = await HistoryStore.syncToGoogleDrive(record, blob, state.settings.appsScriptUrl);
      updateDriveBadge('Drive: Đã lưu', 'badge-ok');
      if (els.saveDriveBtn) els.saveDriveBtn.disabled = true;
      return res;
    } catch (err) {
      updateDriveBadge('Drive: Lỗi lưu', 'badge-warn');
      alert(`Lỗi lưu Google Drive/Sheets: ${err.message}`);
    }
  }

  function refreshHistoryUI(records = HistoryStore.getAllSessions()) {
    const query = els.historyFilterInput ? els.historyFilterInput.value : '';
    HistoryStore.renderHistoryList(els.historyListContainer, records, query, (selected) => {
      loadDocument({
        title: selected.docTitle,
        text: selected.rawText || '',
        sourceType: selected.sourceType,
        inputMeta: selected.inputMeta || {}
      });
      if (els.accuracyScoreText) els.accuracyScoreText.textContent = `${selected.accuracyPct ?? 0}%`;
      if (els.mcToneScoreText) els.mcToneScoreText.textContent = `${selected.mcToneScore ?? '--'}/100`;
      if (els.avgWpmScoreText) els.avgWpmScoreText.textContent = `${selected.wpm ?? 0} từ/phút`;
      if (els.pitchRangeMetric) els.pitchRangeMetric.textContent = selected.pitchRangeText || '--';
      if (els.pitchVariationMetric) els.pitchVariationMetric.textContent = selected.pitchVariationText || '--';

      renderMcFeedback({
        aiUsedNote: `Xem lại lịch sử ngày ${selected.executedAt} (thời lượng ${selected.durationSec || 0}s).`,
        pitchSummary: {
          rangeText: selected.pitchRangeText || '--',
          variationText: selected.pitchVariationText || '',
          note: ''
        },
        strengths: selected.strengths || [],
        improvements: selected.improvements || []
      });

      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bindEvents() {
    // Bật/tắt bảng cấu hình
    els.toggleSettingsBtn?.addEventListener('click', () => {
      els.settingsPanel?.classList.toggle('hidden');
    });

    // Lưu cấu hình Drive & AI
    els.saveSettingsBtn?.addEventListener('click', () => {
      state.settings = HistoryStore.saveSettings({
        appsScriptUrl: (els.appsScriptUrlInput?.value || '').trim(),
        aiApiKey: (els.aiApiKeyInput?.value || '').trim(),
        gradingMode: els.gradingModeSelect?.value || 'auto',
        autoSaveDrive: Boolean(els.autoSaveDriveCheckbox?.checked)
      });
      updateDriveBadge();
      els.settingsPanel?.classList.add('hidden');
    });

    // Chuyển tab 4 nguồn nạp bài
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-source-tab');
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(`tab-${targetTab}`)?.classList.add('active');
      });
    });

    // Tạo bài từ 5 thông số
    els.generateTextBtn?.addEventListener('click', async () => {
      const originalLabel = els.generateTextBtn.textContent;
      els.generateTextBtn.disabled = true;
      els.generateTextBtn.textContent = 'Đang tạo bài...';
      try {
        const generated = await InputManager.generateFromBuilder(state.settings.aiApiKey);
        loadDocument({
          title: generated.title,
          text: generated.text,
          sourceType: generated.sourceType,
          inputMeta: generated.meta
        });
      } catch (err) {
        alert(err.message);
      } finally {
        els.generateTextBtn.disabled = false;
        els.generateTextBtn.textContent = originalLabel;
      }
    });

    // Nạp văn bản dán trực tiếp
    els.applyPasteBtn?.addEventListener('click', () => {
      try {
        const pasted = InputManager.fromPaste();
        loadDocument({
          title: pasted.title,
          text: pasted.text,
          sourceType: pasted.sourceType,
          inputMeta: pasted.meta
        });
      } catch (err) {
        alert(err.message);
      }
    });

    // Đọc file .docx
    els.docxFileInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsedDoc = await InputManager.fromDocxFile(file);
        loadDocument({
          title: parsedDoc.title,
          text: parsedDoc.text,
          sourceType: parsedDoc.sourceType,
          inputMeta: parsedDoc.meta
        });
      } catch (err) {
        alert(err.message);
      }
    });

    // Lấy chữ từ Link (URL) qua Apps Script
    els.fetchUrlBtn?.addEventListener('click', async () => {
      const urlVal = els.articleUrlInput?.value || '';
      const originalLabel = els.fetchUrlBtn.textContent;
      els.fetchUrlBtn.disabled = true;
      els.fetchUrlBtn.textContent = 'Đang lấy chữ...';
      try {
        const fetched = await InputManager.fromUrl(urlVal, state.settings.appsScriptUrl);
        loadDocument({
          title: fetched.title,
          text: fetched.text,
          sourceType: fetched.sourceType,
          inputMeta: fetched.meta
        });
      } catch (err) {
        alert(err.message);
      } finally {
        els.fetchUrlBtn.disabled = false;
        els.fetchUrlBtn.textContent = originalLabel;
      }
    });

    // Tinh chỉnh font chữ, cỡ chữ, kiểu chữ & gợi ý hiển thị
    const onTypographyChange = () => {
      const newSize = Number(els.fontSizeRange?.value) || 28;
      if (els.fontSizeValue) els.fontSizeValue.textContent = `${newSize}px`;

      state.settings = HistoryStore.saveSettings({
        fontFamily: els.fontFamilySelect?.value || state.settings.fontFamily,
        fontSize: newSize,
        fontStyle: els.fontStyleSelect?.value || 'normal',
        highlightLN: Boolean(els.highlightLNCheckbox?.checked),
        showPauseMarks: Boolean(els.showPauseMarksCheckbox?.checked),
        autoScrollFallback: Boolean(els.autoScrollFallbackCheckbox?.checked)
      });

      renderCurrentTeleprompter();
    };

    [
      els.fontFamilySelect,
      els.fontSizeRange,
      els.fontStyleSelect,
      els.highlightLNCheckbox,
      els.showPauseMarksCheckbox,
      els.autoScrollFallbackCheckbox
    ].forEach((ctrl) => {
      ctrl?.addEventListener('change', onTypographyChange);
      ctrl?.addEventListener('input', onTypographyChange);
    });

    // Chạm/bấm vào từ trên khung nhắc chữ để xem chi tiết lỗi / gợi ý L-N
    els.teleprompterBox?.addEventListener('click', (e) => {
      const wordEl = e.target.closest('.tp-word');
      if (!wordEl || !els.wordInspector || !els.inspectorContent) return;
      const wordText = wordEl.textContent || '';
      const noteText = wordEl.getAttribute('data-note') || 'Từ bình thường.';
      els.inspectorContent.textContent = `"${wordText}" — ${noteText}`;
      els.wordInspector.classList.remove('hidden');
    });

    // Ghi âm, tạm dừng, dừng & chấm bài
    els.startRecordBtn?.addEventListener('click', handleStartRecording);
    els.pauseRecordBtn?.addEventListener('click', handlePauseResume);
    els.stopGradeBtn?.addEventListener('click', handleStopAndGrade);

    // Chuyển câu trước / câu sau
    els.prevSentenceBtn?.addEventListener('click', () => {
      TeleprompterGrader.stepSentence(-1);
    });
    els.nextSentenceBtn?.addEventListener('click', () => {
      TeleprompterGrader.stepSentence(1);
    });

    // Lưu thủ công lên Google Drive
    els.saveDriveBtn?.addEventListener('click', () => {
      handleSyncDrive(state.lastSessionRecord, state.lastRecordingBlob);
    });

    // Lọc & xóa lịch sử máy
    els.historyFilterInput?.addEventListener('input', () => {
      refreshHistoryUI();
    });

    els.clearHistoryBtn?.addEventListener('click', () => {
      if (confirm('Xóa toàn bộ lịch sử luyện tập lưu trên trình duyệt này?')) {
        HistoryStore.clearLocalHistory();
        refreshHistoryUI();
      }
    });
  }

  function init() {
    cacheElements();
    syncSettingsToUI();
    bindEvents();
    updateMicBadge('idle');
    RecorderPitch.drawPitchChart([]);
    refreshHistoryUI();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
