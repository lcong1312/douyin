const form = document.querySelector('#downloadForm');
const input = document.querySelector('#url');
const button = document.querySelector('#submitBtn');
const statusBox = document.querySelector('#status');

function setStatus(message, isError = false) {
  statusBox.textContent = message;
  statusBox.classList.toggle('error', isError);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const url = input.value.trim();
  if (!url) return;

  button.disabled = true;
  setStatus('Đang tải video, vui lòng chờ...');

  try {
    const response = await fetch('/api/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const data = await response.json();

    if (!response.ok || !data.ok) {
      throw new Error(data.error || 'Không thể tải video.');
    }

    const downloadLink = document.createElement('a');
    downloadLink.href = data.downloadUrl;
    downloadLink.download = data.fileName || 'video.mp4';
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    setStatus(`Đã tải xong video ${data.platform}.`);
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});
