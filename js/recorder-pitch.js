/**
 * Ghi âm trực tiếp từ micro (MediaRecorder) và đo cao độ (F0 - Hz) / âm lượng
 * theo thời gian thực (Web Audio API) để vẽ biểu đồ đường lên xuống giọng.
 */
const RecorderPitch = (() => {
  let mediaStream = null;
  let mediaRecorder = null;
  let audioChunks = [];
  let audioContext = null;
  let analyser = null;
  let timeDomainBuffer = null;
  let rafId = null;

  let isRecording = false;
  let isPaused = false;
  let pitchSamples = [];
  let canvasEl = null;
  let onStatusChange = null;

  // Thuật toán tự tương quan đơn giản tìm tần số cơ bản (Hz) cho giọng nói
  function detectPitchHz(buffer, sampleRate) {
    let rms = 0;
    for (let i = 0; i < buffer.length; i += 1) {
      const val = buffer[i];
      rms += val * val;
    }
    rms = Math.sqrt(rms / buffer.length);

    // Ngưỡng âm lượng tối thiểu để bỏ qua tiếng ồn nền tĩnh
    if (rms < 0.018) return null;

    const minFreq = 70;
    const maxFreq = 500;
    const minLag = Math.floor(sampleRate / maxFreq);
    const maxLag = Math.floor(sampleRate / minFreq);

    let bestLag = -1;
    let bestCorr = -1;

    for (let lag = minLag; lag <= maxLag && lag < buffer.length; lag += 1) {
      let corr = 0;
      let normA = 0;
      let normB = 0;
      const limit = buffer.length - lag;

      for (let i = 0; i < limit; i += 1) {
        const a = buffer[i];
        const b = buffer[i + lag];
        corr += a * b;
        normA += a * a;
        normB += b * b;
      }

      const denom = Math.sqrt(normA * normB);
      const normalizedCorr = denom > 0 ? corr / denom : 0;

      if (normalizedCorr > bestCorr) {
        bestCorr = normalizedCorr;
        bestLag = lag;
      }
    }

    if (bestLag > 0 && bestCorr > 0.55) {
      return Math.round(sampleRate / bestLag);
    }
    return null;
  }

  function drawPitchChart(samples = pitchSamples) {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    const width = canvasEl.width;
    const height = canvasEl.height;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);

    // Vẽ đường lưới ngang tham chiếu cao độ
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    [0.25, 0.5, 0.75].forEach((ratio) => {
      const y = Math.round(height * ratio);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    });

    const voiced = samples.filter((s) => typeof s.hz === 'number');
    if (voiced.length < 2) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px "Be Vietnam Pro", sans-serif';
      ctx.fillText('Đường lên xuống cao độ (Hz) sẽ hiển thị khi bạn cất giọng đọc...', 16, height / 2 + 4);
      return;
    }

    const minHz = 75;
    const maxHz = 420;
    const padY = 18;
    const usableH = Math.max(20, height - padY * 2);

    const hzToY = (hz) => {
      const clamped = Math.max(minHz, Math.min(maxHz, hz));
      const ratio = (clamped - minHz) / (maxHz - minHz);
      return height - padY - ratio * usableH;
    };

    const recent = samples.slice(-240);
    const stepX = recent.length > 1 ? width / (recent.length - 1) : width;

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();

    let started = false;
    recent.forEach((pt, idx) => {
      if (typeof pt.hz !== 'number') {
        started = false;
        return;
      }
      const x = idx * stepX;
      const y = hzToY(pt.hz);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    });

    ctx.stroke();
  }

  function loopAnalysis() {
    if (!isRecording) return;

    if (!isPaused && analyser && timeDomainBuffer && audioContext) {
      analyser.getFloatTimeDomainData(timeDomainBuffer);
      const hz = detectPitchHz(timeDomainBuffer, audioContext.sampleRate);
      pitchSamples.push({
        time: Date.now(),
        hz
      });
      drawPitchChart(pitchSamples);
    }

    rafId = requestAnimationFrame(loopAnalysis);
  }

  async function start(targetCanvas, statusCallback) {
    canvasEl = targetCanvas || canvasEl;
    onStatusChange = statusCallback || onStatusChange;
    pitchSamples = [];
    audioChunks = [];
    isPaused = false;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Trình duyệt này không hỗ trợ ghi âm từ micro.');
    }

    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      audioContext = new AudioCtx();
      const source = audioContext.createMediaStreamSource(mediaStream);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      timeDomainBuffer = new Float32Array(analyser.fftSize);
      source.connect(analyser);
    }

    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
    const selectedMime = mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';

    mediaRecorder = selectedMime ? new MediaRecorder(mediaStream, { mimeType: selectedMime }) : new MediaRecorder(mediaStream);

    mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        audioChunks.push(event.data);
      }
    };

    mediaRecorder.start(250);
    isRecording = true;

    if (typeof onStatusChange === 'function') {
      onStatusChange('recording');
    }

    loopAnalysis();
  }

  function pause() {
    if (!isRecording || isPaused) return;
    isPaused = true;
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      mediaRecorder.pause();
    }
    if (typeof onStatusChange === 'function') {
      onStatusChange('paused');
    }
  }

  function resume() {
    if (!isRecording || !isPaused) return;
    isPaused = false;
    if (mediaRecorder && mediaRecorder.state === 'paused') {
      mediaRecorder.resume();
    }
    if (typeof onStatusChange === 'function') {
      onStatusChange('recording');
    }
    loopAnalysis();
  }

  function stop() {
    return new Promise((resolve) => {
      isRecording = false;
      isPaused = false;

      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }

      const summarizeAndCleanup = (blob) => {
        const voicedHz = pitchSamples.map((s) => s.hz).filter((hz) => typeof hz === 'number');
        const minHz = voicedHz.length ? Math.min(...voicedHz) : null;
        const maxHz = voicedHz.length ? Math.max(...voicedHz) : null;
        const spreadHz = minHz !== null && maxHz !== null ? maxHz - minHz : 0;

        if (mediaStream) {
          mediaStream.getTracks().forEach((track) => track.stop());
          mediaStream = null;
        }
        if (audioContext && audioContext.state !== 'closed') {
          audioContext.close().catch(() => {});
          audioContext = null;
        }

        const audioUrl = blob ? URL.createObjectURL(blob) : '';

        if (typeof onStatusChange === 'function') {
          onStatusChange('stopped');
        }

        resolve({
          blob,
          audioUrl,
          mimeType: blob ? blob.type || 'audio/webm' : 'audio/webm',
          pitchMetrics: {
            voicedCount: voicedHz.length,
            minHz,
            maxHz,
            spreadHz,
            samples: pitchSamples.slice(-500)
          }
        });
      };

      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.onstop = () => {
          const finalMime = mediaRecorder.mimeType || 'audio/webm';
          const blob = audioChunks.length ? new Blob(audioChunks, { type: finalMime }) : null;
          summarizeAndCleanup(blob);
        };
        mediaRecorder.stop();
      } else {
        summarizeAndCleanup(null);
      }
    });
  }

  function summarizePitch(pitchMetrics, minHealthySpread = 45) {
    if (!pitchMetrics || !pitchMetrics.voicedCount) {
      return {
        rangeText: '--',
        variationText: 'Chưa đo được cao độ',
        spreadHz: 0,
        note: 'Không thu được đủ tín hiệu giọng nói để phân tích lên xuống cao độ.'
      };
    }

    const { minHz, maxHz, spreadHz } = pitchMetrics;
    const rangeText = `${minHz} – ${maxHz} Hz`;

    let variationText = 'Lên xuống hài hòa';
    let note = 'Biên độ cao độ tốt, có độ trầm bổng hỗ trợ nhấn ý.';

    if (spreadHz < minHealthySpread) {
      variationText = 'Hơi đều giọng (ít biến thiên)';
      note = 'Đường cao độ khá phẳng; nên tăng độ nhấn ở từ khóa và hạ giọng nhẹ ở cuối câu.';
    } else if (spreadHz > 165) {
      variationText = 'Dao động cao độ rộng';
      note = 'Biên độ lên xuống khá mạnh; cần giữ hơi đều để tránh bị chênh hoặc hụt giọng.';
    }

    return { rangeText, variationText, spreadHz, note };
  }

  return {
    start,
    pause,
    resume,
    stop,
    drawPitchChart,
    summarizePitch
  };
})();
