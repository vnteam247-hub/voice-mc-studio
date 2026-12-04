/**
 * Nhảy chữ theo giọng nói (Web Speech API) + cuộn dự phòng khi thiết bị không hỗ trợ,
 * tính tốc độ đọc trung bình (từ/phút) và chấm lỗi nhanh trên trình duyệt.
 */
const TeleprompterGrader = (() => {
  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  let recognition = null;
  let fallbackTimer = null;
  let activeWordIndex = -1;
  let currentDoc = null;
  let spokenWordsLog = [];
  let onProgress = null;
  let isActive = false;
  let isPaused = false;

  function start(docModel, options = {}, progressCallback = null) {
    currentDoc = docModel;
    onProgress = progressCallback;
    spokenWordsLog = [];
    activeWordIndex = docModel && docModel.words.length ? 0 : -1;
    isActive = true;
    isPaused = false;

    emitProgress();

    if (SpeechRecognitionCtor) {
      try {
        recognition = new SpeechRecognitionCtor();
        recognition.lang = 'vi-VN';
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = (event) => {
          if (!isActive || isPaused || !currentDoc) return;
          let latestTranscript = '';

          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const transcript = event.results[i][0]?.transcript || '';
            if (event.results[i].isFinal) {
              const tokens = transcript.trim().split(/\s+/).filter(Boolean);
              spokenWordsLog.push(...tokens);
            }
            latestTranscript = transcript;
          }

          advanceWordPointer(latestTranscript);
          emitProgress();
        };

        recognition.onerror = () => {
          if (options.autoScrollFallback) {
            startFallbackTimer(options.fallbackScrollWpm || 130);
          }
        };

        recognition.onend = () => {
          if (isActive && !isPaused && recognition) {
            try {
              recognition.start();
            } catch (_) {
              // Bỏ qua nếu đang dừng
            }
          }
        };

        recognition.start();
        return { mode: 'speech-recognition' };
      } catch (_) {
        // Rơi về cuộn dự phòng nếu không khởi tạo được
      }
    }

    if (options.autoScrollFallback) {
      startFallbackTimer(options.fallbackScrollWpm || 130);
      return { mode: 'fallback-scroll' };
    }

    return { mode: 'manual' };
  }

  function startFallbackTimer(wpm) {
    clearFallbackTimer();
    const msPerWord = Math.max(250, Math.round((60 / Math.max(50, wpm)) * 1000));

    fallbackTimer = setInterval(() => {
      if (!isActive || isPaused || !currentDoc) return;
      if (activeWordIndex < currentDoc.words.length - 1) {
        activeWordIndex += 1;
        emitProgress();
      }
    }, msPerWord);
  }

  function clearFallbackTimer() {
    if (fallbackTimer) {
      clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
  }

  function advanceWordPointer(interimTranscript) {
    if (!currentDoc || !currentDoc.words.length) return;
    const liveTokens = (interimTranscript || '').trim().split(/\s+/).filter(Boolean);
    const totalSpoken = spokenWordsLog.length + liveTokens.length;
    const capped = Math.min(currentDoc.words.length - 1, Math.max(0, totalSpoken - 1));
    activeWordIndex = Math.max(activeWordIndex, capped);
  }

  function pause() {
    isPaused = true;
    clearFallbackTimer();
    if (recognition) {
      try {
        recognition.stop();
      } catch (_) {}
    }
  }

  function resume(options = {}) {
    if (!isActive) return;
    isPaused = false;
    if (recognition) {
      try {
        recognition.start();
      } catch (_) {}
    } else if (options.autoScrollFallback) {
      startFallbackTimer(options.fallbackScrollWpm || 130);
    }
  }

  function stop() {
    isActive = false;
    isPaused = false;
    clearFallbackTimer();

    if (recognition) {
      const ref = recognition;
      recognition = null;
      ref.onresult = null;
      ref.onerror = null;
      ref.onend = null;
      try {
        ref.stop();
      } catch (_) {}
    }

    return {
      spokenWords: [...spokenWordsLog],
      reachedWordCount: Math.max(0, activeWordIndex + 1)
    };
  }

  function stepSentence(direction) {
    if (!currentDoc || !currentDoc.sentences.length) return;
    const currentWord = currentDoc.words[activeWordIndex];
    const currentSentIdx = currentWord ? currentWord.sentenceIndex : 0;
    const nextSentIdx = Math.min(
      currentDoc.sentences.length - 1,
      Math.max(0, currentSentIdx + direction)
    );
    const targetSent = currentDoc.sentences[nextSentIdx];
    if (targetSent && targetSent.wordIndices.length) {
      activeWordIndex = targetSent.wordIndices[0];
      emitProgress();
    }
  }

  function emitProgress() {
    if (typeof onProgress !== 'function' || !currentDoc) return;
    const wordObj = currentDoc.words[activeWordIndex] || null;
    onProgress({
      activeWordIndex,
      activeSentenceIndex: wordObj ? wordObj.sentenceIndex : -1
    });
  }

  /**
   * Chấm nhanh trên trình duyệt: so khớp từ, tính WPM và đánh dấu từ lệch/thiếu cơ bản.
   */
  function gradeLocally(docModel, durationSeconds, spokenWords = [], pitchSummary = {}, config = APP_CONFIG.defaults) {
    const words = docModel?.words || [];
    const totalWords = words.length;
    const safeSec = Math.max(1, Number(durationSeconds) || 1);

    // Reset trạng thái trước khi chấm
    words.forEach((w) => {
      w.status = 'normal';
      w.note = '';
    });

    const spokenCleanList = (spokenWords || []).map((w) => TextFormatter.normalizeForCompare(w)).filter(Boolean);
    const hasSpeechLog = spokenCleanList.length > 0;

    let matchedCount = 0;
    let redCount = 0;
    let yellowCount = 0;

    if (hasSpeechLog) {
      let cursor = 0;
      words.forEach((w) => {
        const target = w.clean;
        if (!target) return;

        let foundAt = -1;
        const lookAheadLimit = Math.min(spokenCleanList.length, cursor + 4);
        for (let i = cursor; i < lookAheadLimit; i += 1) {
          if (spokenCleanList[i] === target) {
            foundAt = i;
            break;
          }
        }

        if (foundAt !== -1) {
          matchedCount += 1;
          cursor = foundAt + 1;
        } else {
          w.status = 'red';
          redCount += 1;
          w.note = w.hasLN
            ? `Từ "${w.raw}" có âm đầu L/N — cần kiểm tra lại cách phát âm hoặc độ rõ từ khi nghe lại.`
            : `Từ "${w.raw}" chưa khớp nhận diện (có thể đọc thiếu, nuốt chữ hoặc phát âm lệch).`;
        }
      });
    } else {
      // Nếu thiết bị không xuất được log nhận diện trực tiếp, đánh dấu nhẹ các từ L/N để người dùng tự rà soát khi nghe lại
      matchedCount = Math.min(totalWords, Math.round((totalWords * (safeSec / 60) * 130) / Math.max(1, totalWords)));
      words.forEach((w) => {
        if (w.hasLN) {
          w.status = 'yellow';
          yellowCount += 1;
          w.note = `Từ "${w.raw}" chứa phụ âm L/N — hãy nghe lại bản ghi âm để tự kiểm tra độ rõ và trọng âm.`;
        }
      });
    }

    const effectiveReadWords = hasSpeechLog
      ? spokenCleanList.length
      : Math.min(totalWords, Math.round((safeSec / 60) * (config.fallbackScrollWpm || 130)));

    const wpm = Math.round((effectiveReadWords / safeSec) * 60);
    const accuracyPct = totalWords > 0
      ? (hasSpeechLog ? Math.round((matchedCount / totalWords) * 100) : Math.min(100, Math.round((effectiveReadWords / totalWords) * 100)))
      : 0;

    // Đánh giá cơ bản kiểu MC / Phát thanh viên
    let paceComment = 'Tốc độ đọc phù hợp nhịp bản tin/MC.';
    if (wpm < (config.idealWpmMin || 115)) {
      paceComment = 'Tốc độ đọc hơi chậm, phù hợp đoạn sâu lắng nhưng cần giữ nhịp liên kết giữa các câu.';
    } else if (wpm > (config.idealWpmMax || 165)) {
      paceComment = 'Tốc độ đọc khá nhanh, dễ bị nuốt chữ hoặc bỏ qua dấu ngắt nhịp.';
    }

    const mcToneScore = Math.max(
      40,
      Math.min(
        98,
        Math.round(
          (pitchSummary.spreadHz >= (config.minHealthyPitchSpreadHz || 45) ? 82 : 66) +
            (wpm >= (config.idealWpmMin || 115) && wpm <= (config.idealWpmMax || 165) ? 10 : 0)
        )
      )
    );

    const strengths = [];
    const improvements = [];

    if (wpm >= (config.idealWpmMin || 115) && wpm <= (config.idealWpmMax || 165)) {
      strengths.push(`Giữ nhịp đọc ổn định ở mức ${wpm} từ/phút.`);
    } else {
      improvements.push(paceComment);
    }

    if (pitchSummary.spreadHz >= (config.minHealthyPitchSpreadHz || 45)) {
      strengths.push(`Có độ lên xuống cao độ (${pitchSummary.rangeText}), tránh bị đều đều.`);
    } else {
      improvements.push(pitchSummary.note || 'Tăng độ nhấn nhá cao độ ở các từ khóa và cuối câu.');
    }

    if (redCount > 0) {
      improvements.push(`Có ${redCount} từ bôi đỏ cần nghe lại và sửa rõ phụ âm/từ đọc.`);
    } else if (yellowCount > 0) {
      improvements.push(`Rà soát ${yellowCount} từ tô vàng (đặc biệt lưu ý âm đầu L/N và trọng âm).`);
    } else {
      strengths.push('Độ khớp từ vựng nhìn chung mạch lạc.');
    }

    return {
      accuracyPct,
      mcToneScore,
      wpm,
      redCount,
      yellowCount,
      paceComment,
      pitchSummary,
      strengths,
      improvements
    };
  }

  return {
    start,
    pause,
    resume,
    stop,
    stepSentence,
    gradeLocally
  };
})();
