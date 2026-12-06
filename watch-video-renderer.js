const watchAsset = { url: 'assets/watch-animation-v1.mp4', bytes: 9591677, frames: 240 };
const quickWatchAsset = { url: 'assets/watch-quick-v1.mp4', bytes: 1806493, frames: 31 };
const watchType = 'video/mp4';
const watchCacheName = 'aureon-watch-animation-v1';

async function openWatchCache() {
  try {
    return await caches.open(watchCacheName);
  } catch {
    return undefined;
  }
}

async function readWatchCache(cache, asset) {
  try {
    const response = await cache?.match(asset.url);
    const blob = await response?.blob();
    return blob?.size === asset.bytes ? blob : undefined;
  } catch {
    return undefined;
  }
}

async function downloadWatch(asset, signal) {
  const response = await fetch(asset.url, { signal });
  if (!response.ok || !response.body) throw new Error('Watch download unavailable');
  const reader = response.body.getReader();
  const parts = [];
  let loaded = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      loaded += value.byteLength;
      if (loaded > asset.bytes) throw new Error('Unexpected watch download size');
      parts.push(value);
    }
  } catch (error) {
    reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (loaded !== asset.bytes) throw new Error('Incomplete watch download');
  return new Blob(parts, { type: watchType });
}

function saveWatchCache(cache, asset, blob) {
  cache?.put(asset.url, new Response(blob, {
    headers: { 'Content-Type': watchType },
  })).catch(() => {});
}

class WatchVideoRenderer {
  constructor(onFrame, onError) {
    this.onFrame = onFrame;
    this.onError = onError;
  }

  async open(blob, signal, frames) {
    this.reset();
    const video = this.video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    this.url = URL.createObjectURL(blob);
    await new Promise((resolve, reject) => {
      const finish = error => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        video.removeEventListener('error', fail);
        video.removeEventListener('loadeddata', ready);
        video.removeEventListener('canplay', ready);
        if (error) reject(error);
        else resolve();
      };
      const abort = () => finish(signal.reason);
      const fail = () => finish(new Error(video.error?.message || 'Watch decoder unavailable'));
      const ready = () => {
        if (video.videoWidth !== 1920 || video.videoHeight !== 1080 || Math.abs(video.duration - frames / 24) > .05) {
          finish(new Error('Unexpected watch dimensions or duration'));
          return;
        }
        finish();
      };
      const timeout = setTimeout(() => finish(new Error('Watch decoder startup timed out')), 15000);
      signal.addEventListener('abort', abort, { once: true });
      video.addEventListener('error', fail, { once: true });
      video.addEventListener('loadeddata', ready, { once: true });
      video.addEventListener('canplay', ready, { once: true });
      if (signal.aborted) abort();
      else video.src = this.url;
    });
    if (signal.aborted || this.video !== video) throw signal.reason || new Error('Watch decoder replaced');
    this.decoded = 0;
    video.addEventListener('seeked', () => {
      if (this.video === video) this.finishSeek();
    });
    video.addEventListener('canplay', () => {
      if (this.video === video) this.finishSeek();
    });
    video.addEventListener('error', () => {
      if (this.video === video) this.onError();
    });
  }

  request(index) {
    if (this.decoded === undefined) return;
    this.wanted = index;
    this.seekLatest();
  }

  seekLatest() {
    if (this.seeking !== undefined || this.decoded === undefined || this.wanted === undefined) return;
    if (this.decoded === this.wanted) {
      if (this.presented !== this.decoded) this.present(this.decoded);
      return;
    }
    this.seeking = this.wanted;
    this.timeout = setTimeout(this.onError, 2500);
    this.video.currentTime = (this.seeking + .25) / 24;
  }

  finishSeek() {
    if (this.seeking === undefined || this.video.seeking
        || this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    clearTimeout(this.timeout);
    const index = this.seeking;
    this.seeking = undefined;
    this.decoded = index;
    if (index === this.wanted || this.presented !== undefined
        && Math.sign(index - this.presented) === Math.sign(this.wanted - this.presented)
        && Math.abs(index - this.wanted) < Math.abs(this.presented - this.wanted)) {
      this.present(index);
    }
    if (this.wanted !== index) this.seekLatest();
  }

  present(index) {
    if (this.onFrame(index, this.video)) this.presented = index;
  }

  reset() {
    clearTimeout(this.timeout);
    const video = this.video;
    this.video = undefined;
    this.wanted = undefined;
    this.decoded = undefined;
    this.presented = undefined;
    this.seeking = undefined;
    if (video) {
      video.removeAttribute('src');
      video.load();
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = undefined;
  }
}
