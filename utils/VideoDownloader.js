const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const CACHE_DIR = path.join(__dirname, '..', 'cache', 'videos');
const CACHE_TTL = 30 * 60 * 1000;

class VideoDownloader {
  constructor() {
    this.cache = new Map();
    this.pending = new Map();
    this.initCache();
  }

  async initCache() {
    await fs.ensureDir(CACHE_DIR);
    await this.cleanOldCache();
  }

  getCachedFilePath(fileName) {
    return path.join(CACHE_DIR, path.basename(fileName));
  }

  detectPlatform(url) {
    if (!url) return null;
    const value = url.toLowerCase();
    if (value.includes('tiktok.com') || value.includes('vm.tiktok.com') || value.includes('vt.tiktok.com')) {
      return 'tiktok';
    }
    if (value.includes('douyin.com') || value.includes('v.douyin.com') || value.includes('iesdouyin.com')) {
      return 'douyin';
    }
    return null;
  }

  extractUrls(text) {
    if (!text) return [];
    const regex = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi;
    return (text.match(regex) || []).map((url) => url.replace(/[.,;!?]+$/, ''));
  }

  async cleanOldCache() {
    try {
      const files = await fs.readdir(CACHE_DIR);
      const now = Date.now();
      for (const file of files) {
        const filePath = path.join(CACHE_DIR, file);
        const stat = await fs.stat(filePath);
        if (now - stat.mtimeMs > CACHE_TTL) {
          await fs.remove(filePath);
        }
      }
    } catch {
      // Cache cleanup should never block a download.
    }
  }

  async download(url) {
    const cached = this.cache.get(url);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL && fs.existsSync(cached.filePath)) {
      return cached.filePath;
    }

    if (this.pending.has(url)) {
      return this.pending.get(url);
    }

    const promise = this.doDownload(url);
    this.pending.set(url, promise);

    try {
      const filePath = await promise;
      this.cache.set(url, { filePath, timestamp: Date.now() });
      return filePath;
    } finally {
      this.pending.delete(url);
    }
  }

  async doDownload(url) {
    const platform = this.detectPlatform(url);
    if (platform === 'tiktok') return this.downloadTikTok(url);
    if (platform === 'douyin') return this.downloadDouyin(url);
    throw new Error('Chỉ hỗ trợ Douyin hoặc TikTok.');
  }

  async resolveRedirect(url) {
    try {
      const response = await axios.head(url, {
        maxRedirects: 0,
        validateStatus: () => true,
        timeout: 10000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });
      return response.headers.location || url;
    } catch (error) {
      return error.response?.headers?.location || url;
    }
  }

  async downloadTikTok(url) {
    try {
      if (url.includes('vm.tiktok.com') || url.includes('vt.tiktok.com')) {
        url = await this.resolveRedirect(url);
      }

      const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`;
      const { data } = await axios.get(apiUrl, { timeout: 15000 });

      if (data.code !== 0 || !data.data) {
        throw new Error(data.msg || 'TikWM không trả dữ liệu video.');
      }

      const videoUrl = data.data.play || data.data.hdplay || data.data.wmplay;
      if (!videoUrl) throw new Error('Không tìm thấy URL video TikTok.');

      return this.downloadFile(videoUrl, `tiktok_${data.data.id || Date.now()}.mp4`, 'https://www.tiktok.com/');
    } catch {
      return this.downloadYtDlp(url);
    }
  }

  async downloadDouyin(url) {
    try {
      let resolvedUrl = url;
      if (url.includes('v.douyin.com')) {
        resolvedUrl = await this.resolveRedirect(url);
      }

      let videoId = resolvedUrl.match(/video\/(\d+)/)?.[1];
      if (!videoId) videoId = resolvedUrl.match(/modal_id=(\d+)/)?.[1];
      if (!videoId) throw new Error('Không thể trích xuất video ID Douyin.');

      const videoUrl = await this.scrapeDouyinPage(videoId, resolvedUrl);
      if (!videoUrl) throw new Error('Không tìm thấy URL video trong trang Douyin.');

      return this.downloadFile(videoUrl, `douyin_${videoId}.mp4`, 'https://www.douyin.com/');
    } catch {
      return this.downloadYtDlp(url);
    }
  }

  async scrapeDouyinPage(videoId, resolvedUrl) {
    const pageUrls = [
      resolvedUrl && resolvedUrl.includes('iesdouyin.com') ? resolvedUrl : null,
      `https://www.iesdouyin.com/share/video/${videoId}/?region=VN`,
      `https://www.douyin.com/jingxuan?modal_id=${videoId}`,
      `https://www.douyin.com/video/${videoId}`,
    ].filter(Boolean);

    for (const pageUrl of pageUrls) {
      try {
        const { data: html } = await axios.get(pageUrl, {
          timeout: 15000,
          headers: {
            'User-Agent': pageUrl.includes('iesdouyin.com')
              ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
              : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
            Accept: 'text/html',
            'Accept-Language': 'zh-CN,zh;q=0.9',
            Referer: pageUrl.includes('iesdouyin.com') ? 'https://www.iesdouyin.com/' : 'https://www.douyin.com/',
          },
        });

        const routerUrl = this.extractDouyinRouterVideoUrl(html);
        if (routerUrl) return routerUrl;

        const renderUrl = this.extractDouyinRenderVideoUrl(html);
        if (renderUrl) return renderUrl;
      } catch {
        // Try the next known Douyin page shape.
      }
    }

    return null;
  }

  extractDouyinRouterVideoUrl(html) {
    const routerMatch = html.match(/<script>window\._ROUTER_DATA = ([\s\S]*?)<\/script>/);
    if (!routerMatch) return null;

    try {
      const routerData = JSON.parse(routerMatch[1].trim());
      const loaderData = routerData.loaderData || {};
      const pageData = loaderData['video_(id)/page'] || Object.values(loaderData).find((value) => value?.videoInfoRes);
      const item = pageData?.videoInfoRes?.item_list?.[0];
      const playAddr = item?.video?.play_addr;
      const urlList = playAddr?.url_list || [];
      let videoUrl = urlList.find((candidate) => /^https?:\/\//.test(candidate));

      if (!videoUrl && playAddr?.uri) {
        videoUrl = `https://aweme.snssdk.com/aweme/v1/play/?line=0&ratio=720p&video_id=${playAddr.uri}`;
      }

      return videoUrl ? videoUrl.replace(/\\u002F/g, '/').replace('/playwm/', '/play/') : null;
    } catch {
      return null;
    }
  }

  extractDouyinRenderVideoUrl(html) {
    const renderMatch = html.match(/<script id="RENDER_DATA"[^>]*>([\s\S]*?)<\/script>/);
    if (!renderMatch) return null;

    const decoded = decodeURIComponent(renderMatch[1]);
    const playAddrMatch = decoded.match(/"playAddr":\[\{[^}]*"src":"(https?:\/\/[^"]+)"/);
    if (playAddrMatch) {
      return playAddrMatch[1].replace(/\\u002F/g, '/').replace('/playwm/', '/play/');
    }

    const playApiMatch = decoded.match(/"playApi":"(https?:\/\/[^"]+)"/);
    return playApiMatch ? playApiMatch[1].replace(/\\u002F/g, '/').replace('/playwm/', '/play/') : null;
  }

  async downloadYtDlp(url) {
    const fileName = `video_${Date.now()}`;
    const outputTemplate = path.join(CACHE_DIR, `${fileName}.%(ext)s`);
    const cookiesPath = path.join(__dirname, '..', 'cookies.txt');
    const args = [
      url,
      '-o',
      outputTemplate,
      '--no-playlist',
      '-f',
      'best[ext=mp4]/best',
      '--no-warnings',
      '--no-check-certificates',
    ];

    if (fs.existsSync(cookiesPath)) {
      args.push('--cookies', cookiesPath);
    }

    await execFileAsync('yt-dlp', args, { timeout: 90000 });

    const files = await fs.readdir(CACHE_DIR);
    const downloaded = files.find((file) => file.startsWith(fileName));
    if (!downloaded) throw new Error('yt-dlp không tạo file output.');

    return path.join(CACHE_DIR, downloaded);
  }

  async downloadFile(url, fileName, referer) {
    await fs.ensureDir(CACHE_DIR);
    const filePath = path.join(CACHE_DIR, fileName);
    const writer = fs.createWriteStream(filePath);

    const response = await axios({
      url,
      method: 'GET',
      responseType: 'stream',
      timeout: 60000,
      maxRedirects: 5,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Referer: referer,
      },
    });

    response.data.pipe(writer);

    return new Promise((resolve, reject) => {
      writer.on('finish', () => resolve(filePath));
      writer.on('error', reject);
    });
  }
}

module.exports = new VideoDownloader();
