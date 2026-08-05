const express = require('express');
const fs = require('fs-extra');
const path = require('path');
const videoDownloader = require('./utils/VideoDownloader');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/download', async (req, res) => {
  const input = String(req.body?.url || '').trim();
  const url = videoDownloader.extractUrls(input).find((candidate) => videoDownloader.detectPlatform(candidate)) || input;
  const platform = videoDownloader.detectPlatform(url);

  if (!input) {
    return res.status(400).json({ error: 'Vui lòng nhập link hoặc đoạn chia sẻ video.' });
  }

  if (!platform) {
    return res.status(400).json({ error: 'Không tìm thấy link Douyin hoặc TikTok trong nội dung đã nhập.' });
  }

  try {
    const filePath = await videoDownloader.download(url);
    if (!filePath || !(await fs.pathExists(filePath))) {
      return res.status(422).json({ error: 'Không thể tải video từ link này.' });
    }

    const fileName = path.basename(filePath);
    res.json({
      ok: true,
      platform,
      fileName,
      downloadUrl: `/api/file/${encodeURIComponent(fileName)}`,
    });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Có lỗi khi tải video.' });
  }
});

app.get('/api/file/:fileName', async (req, res) => {
  const safeName = path.basename(req.params.fileName);
  const filePath = videoDownloader.getCachedFilePath(safeName);

  if (!(await fs.pathExists(filePath))) {
    return res.status(404).send('File không tồn tại hoặc đã hết hạn.');
  }

  res.download(filePath, safeName);
});

app.listen(PORT, () => {
  console.log(`Downloader is running at http://localhost:${PORT}`);
});
