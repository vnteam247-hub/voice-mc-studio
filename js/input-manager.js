/**
 * Quản lý 4 nguồn nạp văn bản đầu vào:
 * 1. Tạo bài luyện từ 5 thông số (Ngữ cảnh, Kiểu, Số từ, Mục đích, Lưu ý)
 * 2. Dán văn bản trực tiếp
 * 3. Đọc file Word (.docx) qua Mammoth.js
 * 4. Lấy nội dung từ đường link (URL) qua Google Apps Script
 */
const InputManager = (() => {
  function getBuilderParams() {
    return {
      context: (document.getElementById('contextInput')?.value || '').trim() || 'Ngữ cảnh chung',
      style: (document.getElementById('styleSelect')?.value || 'Bản tin').trim(),
      targetWords: Math.max(50, Number(document.getElementById('wordCountInput')?.value) || 300),
      purpose: (document.getElementById('purposeInput')?.value || '').trim() || 'Luyện phát âm L/N và ngữ điệu MC',
      notes: (document.getElementById('notesInput')?.value || '').trim() || 'Đọc rõ ràng, ngắt nhịp hợp lý'
    };
  }

  function buildPromptFromParams(params) {
    return [
      `Hãy viết một văn bản tiếng Việt để luyện giọng nói, phát âm và dẫn chương trình/phát thanh viên.`,
      `- Ngữ cảnh: ${params.context}`,
      `- Kiểu thể loại: ${params.style}`,
      `- Độ dài mục tiêu: khoảng ${params.targetWords} từ`,
      `- Mục đích luyện: ${params.purpose}`,
      `- Lưu ý đặc biệt: ${params.notes}`,
      `Yêu cầu: Nội dung mạch lạc, tự nhiên, giàu từ vựng có âm đầu L và N để luyện phân biệt, chia đoạn rõ ràng, phù hợp để đọc to thành tiếng.`
    ].join('\n');
  }

  async function generateWithAI(promptText, apiKey) {
    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }]
      })
    });

    if (!response.ok) {
      throw new Error(`Lỗi gọi AI (${response.status})`);
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!text.trim()) {
      throw new Error('AI không trả về nội dung văn bản');
    }
    return text.trim();
  }

  function buildFallbackArticle(params) {
    const lowerCtx = params.context.toLowerCase();
    let basePool = [APP_CONFIG.sampleTemplates.defaultLead];

    if (lowerCtx.includes('golf') || lowerCtx.includes('giải đấu')) {
      basePool = [APP_CONFIG.sampleTemplates.golf, APP_CONFIG.sampleTemplates.defaultLead];
    } else if (lowerCtx.includes('quê') || lowerCtx.includes('làng') || lowerCtx.includes('thơ')) {
      basePool = [APP_CONFIG.sampleTemplates.rural, APP_CONFIG.sampleTemplates.defaultLead];
    } else {
      basePool = [APP_CONFIG.sampleTemplates.defaultLead, APP_CONFIG.sampleTemplates.golf, APP_CONFIG.sampleTemplates.rural];
    }

    const intro = `[${params.style} · ${params.context}] ${params.notes}. `;
    let combined = intro;
    let idx = 0;

    while (countWords(combined) < params.targetWords) {
      const chunk = basePool[idx % basePool.length];
      combined += (combined.endsWith(' ') ? '' : ' ') + chunk;
      idx += 1;
      if (idx > 30) break;
    }

    const words = combined.trim().split(/\s+/);
    const trimmed = words.slice(0, params.targetWords).join(' ');
    return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
  }

  async function generateFromBuilder(aiApiKey) {
    const params = getBuilderParams();
    const prompt = buildPromptFromParams(params);
    let text = '';
    let usedAi = false;

    if (aiApiKey) {
      try {
        text = await generateWithAI(prompt, aiApiKey);
        usedAi = true;
      } catch (err) {
        console.warn('Không gọi được AI, chuyển sang mẫu dự phòng:', err);
        text = buildFallbackArticle(params);
      }
    } else {
      text = buildFallbackArticle(params);
    }

    return {
      title: `${params.style} — ${params.context} (${countWords(text)} từ)`,
      text,
      sourceType: 'builder',
      usedAi,
      meta: {
        context: params.context,
        style: params.style,
        targetWords: params.targetWords,
        purpose: params.purpose,
        notes: params.notes
      }
    };
  }

  function fromPaste() {
    const rawText = (document.getElementById('pasteTextarea')?.value || '').trim();
    if (!rawText) {
      throw new Error('Vui lòng dán nội dung văn bản trước khi nạp.');
    }
    const customTitle = (document.getElementById('pasteTitleInput')?.value || '').trim();
    return {
      title: customTitle || `Văn bản dán trực tiếp (${countWords(rawText)} từ)`,
      text: rawText,
      sourceType: 'paste',
      usedAi: false,
      meta: {}
    };
  }

  async function fromDocxFile(file) {
    if (!file) {
      throw new Error('Vui lòng chọn một file .docx.');
    }
    if (typeof mammoth === 'undefined') {
      throw new Error('Thư viện đọc file .docx chưa tải xong, vui lòng kiểm tra kết nối mạng.');
    }
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    const cleaned = (result.value || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!cleaned) {
      throw new Error('Không trích xuất được nội dung chữ từ file .docx này.');
    }
    return {
      title: `${file.name} (${countWords(cleaned)} từ)`,
      text: cleaned,
      sourceType: 'docx',
      usedAi: false,
      meta: { fileName: file.name }
    };
  }

  async function fromUrl(targetUrl, appsScriptUrl) {
    const cleanUrl = (targetUrl || '').trim();
    if (!cleanUrl) {
      throw new Error('Vui lòng nhập đường link bài viết (URL).');
    }
    if (!appsScriptUrl) {
      throw new Error('Cần nhập Google Apps Script Web App URL trong mục Cấu hình để lấy chữ từ link.');
    }

    const requestUrl = `${appsScriptUrl}${appsScriptUrl.includes('?') ? '&' : '?'}url=${encodeURIComponent(cleanUrl)}`;
    const res = await fetch(requestUrl);
    if (!res.ok) {
      throw new Error(`Không thể kết nối tới Apps Script (${res.status}).`);
    }

    const data = await res.json();
    if (!data.ok || !data.text) {
      throw new Error(data.error || 'Không lấy được nội dung chữ từ đường link này.');
    }

    const text = String(data.text).trim();
    return {
      title: `Bài từ link (${countWords(text)} từ)`,
      text,
      sourceType: 'url',
      usedAi: false,
      meta: { url: cleanUrl }
    };
  }

  function countWords(text) {
    const tokens = (text || '').trim().split(/\s+/).filter(Boolean);
    return tokens.length;
  }

  return {
    generateFromBuilder,
    fromPaste,
    fromDocxFile,
    fromUrl,
    countWords
  };
})();
