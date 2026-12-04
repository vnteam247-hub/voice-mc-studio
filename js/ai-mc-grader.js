/**
 * Chấm sâu giọng nói sau ghi âm bằng AI (Gemini Multimodal Audio):
 * - Phát hiện từ phát âm sai / lệch phụ âm đầu L & N / nuốt chữ -> tô đỏ ('red')
 * - Phát hiện từ hoặc đoạn thiếu trọng âm, thiếu truyền cảm, ngữ điệu chưa đạt MC -> tô vàng ('yellow')
 * - Trả về nhận xét tổng quan kiểu phát thanh viên / MC
 */
const AiMcGrader = (() => {
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const raw = String(reader.result || '');
        const idx = raw.indexOf(',');
        resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
      };
      reader.onerror = () => reject(new Error('Không thể đọc file âm thanh để gửi cho AI.'));
      reader.readAsDataURL(blob);
    });
  }

  function extractJsonBlock(rawText) {
    const cleaned = String(rawText || '')
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    return JSON.parse(cleaned);
  }

  /**
   * Trả về kết quả chuẩn nếu thành công, hoặc ném lỗi để app.js giữ nguyên kết quả chấm trình duyệt.
   */
  async function gradeWithAudio(docModel, audioBlob, mimeType, apiKey, localSummary = {}) {
    if (!apiKey) {
      throw new Error('Chưa nhập AI API Key.');
    }
    if (!audioBlob || audioBlob.size === 0) {
      throw new Error('Không có file ghi âm để AI phân tích.');
    }

    const indexedWords = (docModel?.words || []).map((w) => ({
      index: w.index,
      word: w.raw,
      hasLN: w.hasLN
    }));

    const base64Audio = await blobToBase64(audioBlob);
    const cleanMime = (mimeType || audioBlob.type || 'audio/webm').split(';')[0];

    const instruction = [
      'Bạn là huấn luyện viên giọng nói, phát âm tiếng Việt và dẫn chương trình/phát thanh viên chuyên nghiệp.',
      'Hãy nghe kỹ file ghi âm đính kèm và đối chiếu với danh sách từ theo chỉ số (index) của văn bản gốc.',
      'Nhiệm vụ:',
      '1. Đánh dấu "red" cho các từ bị đọc sai, đọc thiếu, nuốt chữ, hoặc phát âm lệch/ngọng phụ âm đầu L và N.',
      '2. Đánh dấu "yellow" cho các từ hoặc cụm từ đọc chưa có trọng âm, lên xuống giọng chưa đạt, thiếu truyền cảm hoặc chưa rõ chữ kiểu phát thanh viên/MC.',
      '3. Đưa ra điểm ngữ điệu/truyền cảm MC (0-100), danh sách điểm mạnh (strengths) và danh sách điểm cần cải thiện (improvements) bằng tiếng Việt ngắn gọn, thực tế.',
      'Chỉ trả về đúng một đối tượng JSON hợp lệ (không thêm lời dẫn ngoài JSON) theo cấu trúc sau:',
      JSON.stringify({
        mcToneScore: 80,
        wordMarks: [
          { index: 0, mark: 'red', note: 'Lý do ngắn gọn' },
          { index: 1, mark: 'yellow', note: 'Gợi ý trọng âm/truyền cảm/ngắt nhịp' }
        ],
        strengths: ['...'],
        improvements: ['...']
      }),
      'Danh sách từ văn bản gốc:',
      JSON.stringify(indexedWords),
      'Thông số đo phụ trợ trên trình duyệt:',
      JSON.stringify({
        wpm: localSummary.wpm || 0,
        pitchRange: localSummary.pitchSummary?.rangeText || '--',
        pitchVariation: localSummary.pitchSummary?.variationText || '--'
      })
    ].join('\n');

    const endpoint =
      `[https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$](https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$){encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: instruction },
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: base64Audio
                }
              }
            ]
          }
        ]
      })
    });

    if (!response.ok) {
      throw new Error(`AI API trả về lỗi (${response.status}).`);
    }

    const data = await response.json();
    const modelText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = extractJsonBlock(modelText);

    return {
      mcToneScore: typeof parsed.mcToneScore === 'number' ? Math.max(0, Math.min(100, Math.round(parsed.mcToneScore))) : null,
      wordMarks: Array.isArray(parsed.wordMarks) ? parsed.wordMarks : [],
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
      improvements: Array.isArray(parsed.improvements) ? parsed.improvements : []
    };
  }

  function applyAiMarksToDoc(docModel, wordMarks = []) {
    if (!docModel || !Array.isArray(docModel.words)) return { redCount: 0, yellowCount: 0 };

    // Giữ kết quả từ trình duyệt trước đó, sau đó chồng lớp đánh dấu chi tiết từ AI
    wordMarks.forEach((item) => {
      const idx = Number(item.index);
      const wordObj = docModel.words[idx];
      if (!wordObj) return;

      if (item.mark === 'red') {
        wordObj.status = 'red';
        wordObj.note = item.note || `Từ "${wordObj.raw}" cần kiểm tra phát âm / L-N / độ rõ chữ.`;
      } else if (item.mark === 'yellow' && wordObj.status !== 'red') {
        wordObj.status = 'yellow';
        wordObj.note = item.note || `Từ "${wordObj.raw}" cần nhấn trọng âm hoặc tăng độ truyền cảm.`;
      }
    });

    let redCount = 0;
    let yellowCount = 0;
    docModel.words.forEach((w) => {
      if (w.status === 'red') redCount += 1;
      else if (w.status === 'yellow') yellowCount += 1;
    });

    return { redCount, yellowCount };
  }

  return {
    gradeWithAudio,
    applyAiMarksToDoc
  };
})();
