/**
 * Cấu hình trung tâm của website Luyện Giọng, Phát Âm L/N & MC.
 * Chỉnh sửa các thông số tại đây để áp dụng cho toàn hệ thống.
 */
const APP_CONFIG = {
  storageKeys: {
    settings: 'mc_studio_settings_v1',
    history: 'mc_studio_history_v1'
  },

  defaults: {
    // Web App URL của Google Apps Script (lưu audio lên Drive, ghi lịch sử vào Sheets & lấy text từ URL)
    appsScriptUrl:
      'https://script.google.com/macros/s/AKfycbwhPjF7JVL5fi9nWz6KY5zDXWTUZK7h2-deBHyKw9IE64EHICfXymrI1BMA9uD5FoYc/exec',
    // Khuyến nghị để trống trên repo công khai; người dùng tự nhập vào ô Cấu hình để lưu cục bộ
    aiApiKey: '',
    gradingMode: 'auto', // 'auto' | 'local' | 'ai'
    autoSaveDrive: true,

    // Tinh chỉnh hiển thị khung đọc
    fontFamily: "'Be Vietnam Pro', sans-serif",
    fontSize: 28,
    fontStyle: 'normal', // 'normal' | 'bold' | 'italic'
    highlightLN: true,
    showPauseMarks: true,
    autoScrollFallback: true,

    // Tốc độ đọc tham chiếu (từ / phút) cho bản tin & MC
    idealWpmMin: 115,
    idealWpmMax: 165,
    fallbackScrollWpm: 130,

    // Ngưỡng đánh giá biến thiên cao độ (Hz) để phát hiện nói đều giọng
    minHealthyPitchSpreadHz: 45,
    maxRecordingSeconds: 180
  },

  // Mẫu văn bản dự phòng khi tạo bài từ 5 thông số mà chưa cấu hình AI API
  sampleTemplates: {
    defaultLead:
      'Làng quê yên bình đón nắng sớm lan tỏa khắp triền đê, nơi những hàng tre xanh nghiêng mình soi bóng xuống dòng sông lấp lánh. Trên sân cỏ xanh mướt của giải đấu lần này, từng cú phát bóng đều đòi hỏi sự tập trung cao độ, nhịp thở ổn định và cách truyền đạt rõ ràng, mạch lạc để người nghe cảm nhận trọn vẹn tinh thần thể thao.',
    golf:
      'Trên thảm cỏ xanh mướt của giải đấu golf năm nay, từng bước di chuyển trên fairway lẫn vùng green đều cần sự điềm tĩnh và chuẩn xác. Người dẫn chương trình và phát thanh viên khi truyền tải diễn biến giải đấu cần giữ nhịp thở đều đặn, làm nổi bật những pha xử lý bản lĩnh, đồng thời phát âm tròn vành rõ chữ, phân biệt rạch ròi âm đầu L và N để thông tin đến với khán giả luôn lưu loát, tự nhiên và giàu năng lượng.',
    rural:
      'Nắng mai nhẹ nhàng trải dọc con đường làng rợp bóng tre xanh, mang theo hương lúa non lan tỏa trong làn gió mát lành. Những người con xa quê trở về, lắng nghe lời kể trầm ấm, mộc mạc mà sâu lắng về mùa gặt, về phiên chợ quê và những đổi thay nhịp sống hôm nay, với từng lời lẽ chậm rãi, rõ ràng và chan chứa tình cảm.'
  }
};
