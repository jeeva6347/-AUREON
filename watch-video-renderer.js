class WatchVideoRenderer {
  constructor({ onReady, onFrame, onActivate, onFallback, getDisplayed }) {
    this.onReady = onReady;
    this.onFrame = onFrame;
    this.onActivate = onActivate;
    this.onFallback = onFallback;
    this.getDisplayed = getDisplayed;
    this.framesPerSecond = 24;
    this.state = 'idle';
  }

  canPreload() {
    const connection = navigator.connection;
    if (location.protocol === 'file:' || connection?.saveData
        || matchMedia('(prefers-reduced-data: reduce)').matches) return false;
    if (connection?.effectiveType && connection.effectiveType !== '4g') return false;
    if (connection?.downlink > 0 && connection.downlink < 5) return false;
    return (navigator.deviceMemory || 4) >= 4;
  }

  async prepare() {
    if (this.state !== 'idle') return;
    if (!this.canPreload()) {
      this.state = 'skipped';
      return;
    }
    this.state = 'loading';
    const controller = new AbortController();
    const connection = navigator.connection;
    const connectionChanged = () => {
      if (!this.canPreload()) controller.abort();
    };
    connection?.addEventListener?.('change', connectionChanged);
    const start = performance.now();
    const timeout = setTimeout(() => controller.abort(), 95000);
    try {
      const response = await fetch('assets/watch.mp4', { priority: 'low', signal: controller.signal });
      if (!response.ok) throw new Error('Original watch video unavailable');
      const reader = response.body?.getReader();
      const parts = [];
      let bytes = 0;
      const checkRate = setInterval(() => {
        if (performance.now() - start > 7000 && bytes * 8 / (performance.now() - start) < 3200) {
          controller.abort();
        }
      }, 1500);
      let blob;
      try {
        if (reader) {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            parts.push(value);
          }
          blob = new Blob(parts, { type: 'video/mp4' });
        } else {
          blob = await response.blob();
        }
      } finally {
        clearInterval(checkRate);
        reader?.releaseLock();
        parts.length = 0;
      }
      this.attach(blob);
    } catch {
      this.fallBack();
    } finally {
      clearTimeout(timeout);
      connection?.removeEventListener?.('change', connectionChanged);
    }
  }

  attach(blob) {
    if (blob.size !== 27999359) {
      this.fallBack();
      return;
    }
    const video = this.video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.addEventListener('error', () => this.fallBack());
    video.addEventListener('seeked', () => this.finishSeek());
    video.addEventListener('loadeddata', () => {
      if (this.state !== 'loading' || video.videoWidth !== 1920 || video.videoHeight !== 1080) {
        this.fallBack();
        return;
      }
      clearTimeout(this.timeout);
      this.decoded = 0;
      this.state = 'priming';
      this.onReady();
    }, { once: true });
    this.url = URL.createObjectURL(blob);
    this.timeout = setTimeout(() => this.fallBack(), 5000);
    video.src = this.url;
  }

  request(index) {
    if (this.state !== 'priming' && this.state !== 'active') return;
    this.wanted = index;
    this.seekLatest();
  }

  seekLatest() {
    if (this.seeking !== undefined || this.wanted === undefined) return;
    if (this.decoded === this.wanted) {
      this.present(this.decoded);
      return;
    }
    this.seeking = this.wanted;
    this.timeout = setTimeout(() => this.fallBack(), 1400);
    this.video.currentTime = (this.seeking + .25) / this.framesPerSecond;
  }

  finishSeek() {
    if (this.seeking === undefined || !this.video || this.video.seeking) return;
    if (this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    clearTimeout(this.timeout);
    const index = this.seeking;
    this.seeking = undefined;
    this.decoded = index;
    this.present(index);
    if (this.state === 'active' && this.wanted !== index) this.seekLatest();
  }

  present(index) {
    if (this.state === 'priming') {
      if (index !== this.getDisplayed()) {
        this.onReady();
        return;
      }
      // Keep the already painted matching frame on the canvas through the handoff.
      this.state = 'active';
      this.onActivate();
      return;
    }
    const displayed = this.getDisplayed();
    if (index !== displayed && (index === this.wanted
        || (Math.sign(index - displayed) === Math.sign(this.wanted - displayed)
        && Math.abs(index - this.wanted) < Math.abs(displayed - this.wanted)))) {
      this.onFrame(index, this.video);
    }
  }

  redraw(index) {
    if (this.state === 'active' && this.seeking === undefined
        && this.decoded === index && this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      this.onFrame(index, this.video);
    }
  }

  fallBack() {
    if (this.state === 'failed') return;
    this.state = 'failed';
    clearTimeout(this.timeout);
    this.seeking = undefined;
    if (this.video) {
      this.video.removeAttribute('src');
      this.video.load();
      this.video = undefined;
    }
    if (this.url) {
      URL.revokeObjectURL(this.url);
      this.url = undefined;
    }
    this.onFallback();
  }
}
