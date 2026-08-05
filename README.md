# Douyin / TikTok Downloader

Web tải video Douyin hoặc TikTok bằng Node.js. Có thể dán trực tiếp link video hoặc dán nguyên đoạn chia sẻ từ Douyin/TikTok, hệ thống sẽ tự tách link và tải file MP4 về máy.

## Tính năng

- Hỗ trợ link TikTok và Douyin.
- Tự tách link từ nguyên đoạn nội dung chia sẻ.
- Nhấn `Enter` để tải nhanh.
- Tải xong tự download file MP4, không cần bấm thêm.
- Có cache video tạm thời trong thư mục `cache/`.

## Cài đặt

Yêu cầu Node.js 18 trở lên.

```bash
npm install
```

## Chạy project

```bash
npm start
```

Mở trình duyệt tại:

```text
http://localhost:3000
```

## Cách dùng

1. Dán link TikTok/Douyin hoặc nguyên đoạn chia sẻ vào ô nhập.
2. Bấm `Tải ngay` hoặc nhấn `Enter`.
3. Chờ hệ thống xử lý.
4. File MP4 sẽ tự tải về máy.

Ví dụ nội dung hợp lệ:

```text
https://v.douyin.com/xxxxxxx/
```

Hoặc:

```text
Nội dung chia sẻ ... https://v.douyin.com/xxxxxxx/ 复制此链接...
```

## Lưu ý

- TikTok được tải qua API TikWM.
- Douyin sẽ thử lấy video trực tiếp từ trang chia sẻ.
- Nếu một số link Douyin bị chặn hoặc yêu cầu xác thực, có thể cần thêm file `cookies.txt` vào thư mục gốc project.
- Nếu muốn dùng fallback bằng `yt-dlp`, hãy cài `yt-dlp` trên máy và đảm bảo lệnh `yt-dlp` chạy được trong terminal.

## Cấu trúc

```text
.
├── public/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── utils/
│   └── VideoDownloader.js
├── server.js
├── package.json
└── README.md
```
