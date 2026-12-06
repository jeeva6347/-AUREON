class WatchFrameCache {
  constructor(onFrame) {
    const memory = navigator.deviceMemory || 4;
    this.limit = memory <= 4 ? 6 : 10;
    this.concurrency = memory <= 4 ? 3 : 4;
    this.onFrame = onFrame;
    this.frames = new Map();
    this.compressed = new Map();
    this.compressedBytes = 0;
    this.compressedLimit = (memory <= 4 ? 3 : 6) * 1024 ** 2;
    this.pending = new Map();
    this.failed = new Map();
    this.decodes = new Map();
    this.queue = [];
    this.ready = false;
  }

  async prepare() {
    let capabilityTimeout;
    try {
      if (typeof VideoDecoder === 'undefined' || typeof createImageBitmap === 'undefined') return;
      const response = await fetch('assets/watch-index.json', { signal: AbortSignal.timeout?.(4500) });
      if (!response.ok) return;
      this.source = await response.json();
      const config = {
        codec: this.source.codec,
        description: new Uint8Array(this.source.description),
        codedWidth: this.source.width,
        codedHeight: this.source.height,
        optimizeForLatency: true,
      };
      const support = await Promise.race([
        VideoDecoder.isConfigSupported(config),
        new Promise(resolve => { capabilityTimeout = setTimeout(resolve, 2500); }),
      ]);
      if (!support?.supported) return;
      this.decoder = new VideoDecoder({
        output: frame => this.finishDecode(frame),
        error: error => this.disableDecoder(error),
      });
      this.decoder.configure(config);
    } catch {
      this.disableDecoder(new Error('Native packet decoder unavailable'));
    } finally {
      clearTimeout(capabilityTimeout);
      this.ready = true;
      this.pump();
    }
  }

  prioritize(indices) {
    const queue = [...new Set(indices)].slice(0, this.limit - 1);
    if (queue.length === this.queue.length && queue.every((index, i) => index === this.queue[i])) return;
    this.queue = queue;
    const target = this.queue[0];
    for (const [index, job] of this.pending) {
      if (!this.queue.includes(index) && Math.abs(index - target) > 12 && !job.decoding) {
        job.controller.abort();
      }
    }
    if (!this.frames.has(target) && !this.pending.has(target) && this.pending.size >= this.concurrency) {
      const queued = [...this.pending.entries()]
        .filter(([, job]) => !job.decoding && !job.controller.signal.aborted);
      queued.sort(([a], [b]) => Math.abs(b - target) - Math.abs(a - target));
      if (queued.length && Math.abs(queued[0][0] - target) >= 4) queued[0][1].controller.abort();
    }
    this.pump();
  }

  suspend() {
    this.suspended = true;
    this.queue = [];
    for (const job of this.pending.values()) job.controller.abort();
    for (const [index, image] of this.frames) {
      if (index !== this.displayed) {
        image.close?.();
        this.frames.delete(index);
      }
    }
    this.compressed.clear();
    this.compressedBytes = 0;
  }

  resume() {
    this.suspended = false;
    this.pump();
  }

  pump() {
    if (!this.ready || this.suspended) return;
    for (const index of this.queue) {
      if (this.pending.size >= this.concurrency) break;
      const failure = this.failed.get(index);
      if (this.frames.has(index) || this.pending.has(index)
          || (failure && (failure.attempts >= 2 || failure.until > performance.now()))) continue;
      this.load(index);
    }
  }

  async load(index) {
    const job = { controller: new AbortController(), decoding: false };
    this.pending.set(index, job);
    try {
      let frame;
      try {
        if (this.decoder) frame = await this.loadPacket(index, job);
      } catch {
        if (job.controller.signal.aborted) return;
      }
      frame ??= await this.loadImage(index, job.controller.signal);
      if (job.controller.signal.aborted) {
        frame.close?.();
        return;
      }
      this.failed.delete(index);
      this.frames.set(index, frame);
      this.trim();
      this.onFrame();
    } catch {
      if (!job.controller.signal.aborted) {
        const attempts = (this.failed.get(index)?.attempts || 0) + 1;
        this.failed.set(index, { attempts, until: performance.now() + 900 });
        if (attempts < 2) setTimeout(() => this.pump(), 920);
      }
    } finally {
      this.pending.delete(index);
      this.pump();
    }
  }

  async loadPacket(index, job) {
    let data = this.compressed.get(index);
    if (data) {
      this.compressed.delete(index);
      this.compressed.set(index, data);
    } else {
      data = await this.fetchPacket(index, job.controller.signal);
      if (job.controller.signal.aborted) throw new Error('Source frame no longer needed');
      this.compressed.set(index, data);
      this.compressedBytes += data.byteLength;
      while (this.compressedBytes > this.compressedLimit) {
        const oldest = this.compressed.keys().next().value;
        this.compressedBytes -= this.compressed.get(oldest).byteLength;
        this.compressed.delete(oldest);
      }
    }
    if (!this.decoder || job.controller.signal.aborted) throw new Error('Source frame no longer needed');
    job.decoding = true;
    const timestamp = Math.round(index * 1e6 / this.source.fps);
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => this.disableDecoder(new Error('Source frame decode timed out')), 2500);
      this.decodes.set(timestamp, {
        resolve: bitmap => { clearTimeout(timeout); resolve(bitmap); },
        reject: error => { clearTimeout(timeout); reject(error); },
      });
      try {
        this.decoder.decode(new EncodedVideoChunk({ type: 'key', timestamp, data }));
        this.decoder.flush().catch(error => this.disableDecoder(error));
      } catch (error) {
        this.disableDecoder(error);
      }
    });
  }

  async fetchPacket(index, signal) {
    const size = this.source.packets[index][1];
    const url = 'assets/watch-packets/' + String(index).padStart(3, '0') + '.bin';
    const response = await fetch(url, {
      priority: index === this.queue[0] ? 'high' : 'low',
      signal: this.withTimeout(signal, 6500),
    });
    if (!response.ok) throw new Error('Source frame packet unavailable');
    const data = await response.arrayBuffer();
    if (data.byteLength !== size) throw new Error('Incomplete source frame');
    return data;
  }

  async finishDecode(frame) {
    const pending = this.decodes.get(frame.timestamp);
    this.decodes.delete(frame.timestamp);
    try {
      if (pending) pending.resolve(await createImageBitmap(frame));
    } catch (error) {
      pending?.reject(error);
    } finally {
      frame.close();
    }
  }

  disableDecoder(error) {
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.decoder = undefined;
    for (const pending of this.decodes.values()) pending.reject(error);
    this.decodes.clear();
  }

  async loadImage(index, signal) {
    const url = 'assets/watch-native/' + String(index).padStart(3, '0') + '.webp';
    if (typeof createImageBitmap === 'undefined' || location.protocol === 'file:') {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    }
    const response = await fetch(url, { signal: this.withTimeout(signal, 16000) });
    if (!response.ok) throw new Error('Watch image unavailable');
    return createImageBitmap(await response.blob());
  }

  withTimeout(signal, milliseconds) {
    return typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.any([signal, AbortSignal.timeout(milliseconds)])
      : signal;
  }

  trim() {
    while (this.frames.size > this.limit) {
      const target = this.queue[0];
      const candidates = [...this.frames.keys()].filter(index => index !== this.displayed);
      const unused = candidates.filter(index => !this.queue.includes(index));
      const furthest = (unused.length ? unused : candidates).reduce((a, b) =>
        Math.abs(a - target) >= Math.abs(b - target) ? a : b);
      this.frames.get(furthest).close?.();
      this.frames.delete(furthest);
    }
  }

  closest(position) {
    let selected;
    for (const [index, image] of this.frames) {
      if (!selected || Math.abs(index - position) < Math.abs(selected.index - position)) {
        selected = { index, image };
      }
    }
    return selected;
  }
}
