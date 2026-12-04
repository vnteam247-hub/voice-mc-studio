/**
 * Chuẩn hóa văn bản đọc:
 * - Tách câu, đánh chỉ số từng từ
 * - Nhận diện từ có phụ âm đầu L / N (hỗ trợ tiếng Việt)
 * - Chèn vạch ngắt nhịp (/, //) cho câu dài/dấu câu
 * - Áp dụng font chữ, cỡ chữ, kiểu chữ và hiển thị kết quả chấm (đỏ / vàng)
 */
const TextFormatter = (() => {
  const LN_START_REGEX = /^[lnl\u0142]/i;
  const VI_WORD_REGEX = /^[0-9A-Za-zÀ-ỹ]+$/;

  function hasLNInitial(word) {
    const clean = (word || '').replace(/^[^0-9A-Za-zÀ-ỹ]+|[^0-9A-Za-zÀ-ỹ]+$/g, '');
    if (!clean) return false;
    return LN_START_REGEX.test(clean);
  }

  function normalizeForCompare(word) {
    return (word || '')
      .toLowerCase()
      .replace(/^[^0-9a-zà-ỹ]+|[^0-9a-zà-ỹ]+$/gi, '')
      .trim();
  }

  /**
   * Trả về cấu trúc { sentences: [...], words: [...], totalWords }
   */
  function parseDocument(rawText) {
    const normalized = (rawText || '').replace(/\s+/g, ' ').trim();
    if (!normalized) {
      return { sentences: [], words: [], totalWords: 0 };
    }

    const rawSentences = normalized.match(/[^.!?…]+[.!?…]*/g) || [normalized];
    const sentences = [];
    const words = [];
    let globalWordIndex = 0;

    rawSentences.forEach((sentText, sIdx) => {
      const trimmedSent = sentText.trim();
      if (!trimmedSent) return;

      const tokens = trimmedSent.split(/\s+/);
      const sentWordIndices = [];

      tokens.forEach((tok, tIdx) => {
        const isWord = VI_WORD_REGEX.test(tok.replace(/^[^0-9A-Za-zÀ-ỹ]+|[^0-9A-Za-zÀ-ỹ]+$/g, ''));
        if (isWord) {
          const hasCommaOrSemi = /[,;:]$/.test(tok);
          const isEndSentence = tIdx === tokens.length - 1 && /[.!?…]$/.test(tok);
          const pauseMarker = isEndSentence ? '//' : hasCommaOrSemi ? '/' : '';

          const wordObj = {
            index: globalWordIndex,
            sentenceIndex: sIdx,
            raw: tok,
            clean: normalizeForCompare(tok),
            hasLN: hasLNInitial(tok),
            pauseMarker,
            status: 'normal', // 'normal' | 'red' | 'yellow'
            note: ''
          };

          words.push(wordObj);
          sentWordIndices.push(globalWordIndex);
          globalWordIndex += 1;
        }
      });

      sentences.push({
        index: sIdx,
        text: trimmedSent,
        wordIndices: sentWordIndices
      });
    });

    return {
      sentences,
      words,
      totalWords: words.length
    };
  }

  function applyTypography(boxEl, styleOptions) {
    if (!boxEl || !styleOptions) return;

    boxEl.style.fontFamily = styleOptions.fontFamily || "'Be Vietnam Pro', sans-serif";
    boxEl.style.fontSize = `${Number(styleOptions.fontSize) || 28}px`;

    const mode = styleOptions.fontStyle || 'normal';
    boxEl.style.fontWeight = mode === 'bold' ? '700' : '400';
    boxEl.style.fontStyle = mode === 'italic' ? 'italic' : 'normal';
  }

  function renderTeleprompter(boxEl, docModel, displayOptions, activeState = {}) {
    if (!boxEl) return;

    if (!docModel || !docModel.words || docModel.words.length === 0) {
      boxEl.innerHTML =
        'Hãy tạo bài luyện ở cột bên trái (5 thông số), dán văn bản, tải file <strong>.docx</strong> hoặc nhập link, sau đó bấm <strong>Bắt đầu đọc &amp; Ghi âm</strong>.';
      return;
    }

    const highlightLN = Boolean(displayOptions?.highlightLN);
    const showPauseMarks = Boolean(displayOptions?.showPauseMarks);
    const activeWordIndex = typeof activeState.activeWordIndex === 'number' ? activeState.activeWordIndex : -1;
    const activeSentenceIndex =
      typeof activeState.activeSentenceIndex === 'number' ? activeState.activeSentenceIndex : -1;

    const htmlParts = [];

    docModel.sentences.forEach((sent) => {
      const sentClass = sent.index === activeSentenceIndex ? 'tp-sentence active-sentence' : 'tp-sentence';
      htmlParts.push(`<span class="${sentClass}" data-sentence-index="${sent.index}">`);

      sent.wordIndices.forEach((wIdx) => {
        const w = docModel.words[wIdx];
        const classes = ['tp-word'];

        if (w.status === 'red') {
          classes.push('err-red');
        } else if (w.status === 'yellow') {
          classes.push('warn-yellow');
        } else if (highlightLN && w.hasLN) {
          classes.push('hint-ln');
        }

        if (wIdx === activeWordIndex) {
          classes.push('active-word');
        }

        const safeText = escapeHtml(w.raw);
        const safeNote = escapeHtml(w.note || (w.hasLN ? 'Từ có phụ âm L/N — chú ý bật âm rõ ràng.' : ''));

        htmlParts.push(
          `<span class="${classes.join(' ')}" data-word-index="${w.index}" data-note="${safeNote}">${safeText}</span>`
        );

        if (showPauseMarks && w.pauseMarker) {
          htmlParts.push(`<span class="pause-mark">${w.pauseMarker}</span>`);
        }

        htmlParts.push(' ');
      });

      htmlParts.push('</span>');
    });

    boxEl.innerHTML = htmlParts.join('');

    const activeEl = boxEl.querySelector('.active-word') || boxEl.querySelector('.active-sentence');
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  return {
    parseDocument,
    applyTypography,
    renderTeleprompter,
    hasLNInitial,
    normalizeForCompare
  };
})();
