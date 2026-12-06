const chapters=[
{at:0,name:'Silhouette',title:'Time, refined.',copy:'A sculpted silhouette emerges from the darkness.',feature:'The exterior',detail:'Polished metal, warm gold-tone accents and a textured black strap.'},
{at:.27,name:'Crystal',title:'Beyond the surface.',copy:'The transparent cover lifts away from the face.',feature:'The crystal',detail:'A curved transparent surface frames the open-worked dial.'},
{at:.46,name:'Movement',title:'Precision, exposed.',copy:'Discover the intricate forms within the skeleton-inspired design.',feature:'The mechanism',detail:'Interlocking gold-tone gears, metallic bridges and jewel-like accents.'},
{at:.67,name:'Assembly',title:'Every detail aligned.',copy:'Separated elements return toward the watch face.',feature:'The assembly',detail:'Layered components converge to restore the distinctive silhouette.'},
{at:.86,name:'Signature',title:'The art of time.',copy:'A final encounter with light, texture and form.',feature:'The signature',detail:'AUREON branding, sculpted hands and a rich black-and-gold palette.'}];

const tour = document.querySelector('.tour');
const stage = document.querySelector('.stage');
const experienceLinks = document.querySelectorAll('a[href="#experience"]');
const preview = document.querySelector('#watch-preview');
const previewContext = preview.getContext('2d');
const timeline = document.querySelector('#scrub');
const percent = document.querySelector('#percent');
const chapterNav = document.querySelector('.chapter-nav');
const story = document.querySelector('.story-copy');
const previous = document.querySelector('#prev');
const next = document.querySelector('#next');
const scrollToggle = document.querySelector('#scroll-toggle');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const lastFrame = Number(timeline.max);
const sourceWidth = 1920;
const sourceHeight = 1080;
const sourceAspect = sourceWidth / sourceHeight;
const dprLimit = (navigator.deviceMemory || 4) <= 4 ? 1.5 : 2;
const loadingPanel = document.querySelector('#watch-loading');
const loadStatus = document.querySelector('#watch-load-status');
const loadMeter = document.querySelector('#watch-load-meter');
const downloadProgress = document.querySelector('#watch-download');
const loadPercent = document.querySelector('#watch-load-percent');
const loadHint = document.querySelector('#watch-load-hint');
const loadButton = document.querySelector('#watch-load');
const stillsButton = document.querySelector('#watch-stills');
const videoRenderer = new WatchVideoRenderer(presentAnimation, animationFailed);
const stills = new Map();
let target = 0;
let displayed = -1;
let displayedImage;
let redraw = false;
let outputSize;
let renderRequest = 0;
let scrollEnabled = false;
let motionOverride = false;
let currentChapter = -1;
let transition;
let readScroll = false;
let uiFrame = -1;
let phase = 'offer';
let loadTask;
let cacheStatus;
let progress = 0;
let shownProgress = -1;
let progressRequest = 0;

const tourObserver = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.intersectionRatio >= .15)) discoverTour();
}, { threshold: .15 });

function discoverTour() {
  tourObserver.disconnect();
  if (phase === 'offer') startAnimation();
}

function prefersStills() {
  const connection = navigator.connection;
  return connection?.saveData || matchMedia('(prefers-reduced-data: reduce)').matches
    || (connection?.effectiveType && connection.effectiveType !== '4g')
    || (connection?.downlink > 0 && connection.downlink < 3);
}

function setPhase(nextPhase, message, hint) {
  phase = nextPhase;
  tour.dataset.state = nextPhase;
  loadingPanel.hidden = nextPhase === 'ready';
  loadMeter.hidden = nextPhase !== 'loading';
  loadButton.disabled = nextPhase === 'loading';
  stillsButton.hidden = nextPhase === 'static';
  loadStatus.textContent = message;
  loadHint.textContent = hint;
  timeline.disabled = nextPhase !== 'ready';
}

function updateDownload(loaded) {
  progress = Math.min(100, Math.floor(loaded / watchAsset.bytes * 100));
  if (!progressRequest) progressRequest = requestAnimationFrame(() => {
    progressRequest = 0;
    if (phase !== 'loading' || shownProgress === progress) return;
    shownProgress = progress;
    downloadProgress.value = progress;
    loadPercent.textContent = progress + '%';
  });
}

async function startAnimation(force = false) {
  if (phase === 'ready') return;
  if (loadTask) {
    if (force) loadTask.force = true;
    return;
  }
  const task = loadTask = { force, controller: new AbortController() };
  const signal = task.controller.signal;
  try {
    const cache = await openWatchCache();
    const cached = await readWatchCache(cache);
    if (signal.aborted) return;
    if (!cached && !task.force && prefersStills()) {
      setPhase('static', 'Explore in stills', 'Choose a chapter, or download the animation when you’re ready.');
      return;
    }
    cacheStatus = cached ? 'hit' : 'download';
    setPhase('loading', 'Loading the watch animation', 'The 9.6 MB animation downloads once. You can explore stills while you wait.');
    shownProgress = -1;
    updateDownload(cached ? watchAsset.bytes : 0);
    const blob = cached || await downloadWatch(signal, updateDownload);
    if (signal.aborted) return;
    loadStatus.textContent = 'Preparing the watch animation';
    await videoRenderer.open(blob, signal);
    if (signal.aborted) return;
    if (!cached) saveWatchCache(cache, blob);
    videoRenderer.request(Math.round(target));
  } catch (error) {
    if (!signal.aborted) {
      console.warn('AUREON watch animation unavailable', error);
      animationFailed();
    }
  } finally {
    if (loadTask === task) loadTask = undefined;
  }
}

function showStills() {
  tourObserver.disconnect();
  loadTask?.controller.abort();
  loadTask = undefined;
  videoRenderer.reset();
  setPhase('static', 'Explore in stills', 'Choose a chapter to see the watch in full detail.');
  updateMode(false);
  showStill(currentChapter);
}

function animationFailed() {
  showStills();
  loadStatus.textContent = 'Animation unavailable';
  loadHint.textContent = 'Explore the chapter stills or retry the download.';
}

async function showStill(chapterIndex) {
  if (chapterIndex < 0) return;
  if (!stills.has(chapterIndex)) {
    const image = new Image();
    const number = String(chapters[chapterIndex].frame).padStart(3, '0');
    image.src = 'assets/watch-native/' + number + '.webp';
    stills.set(chapterIndex, image.decode().then(() => image));
  }
  try {
    const image = await stills.get(chapterIndex);
    if (phase !== 'ready' && currentChapter === chapterIndex) {
      drawFrame({ index: chapters[chapterIndex].frame, image });
    }
  } catch {
    stills.delete(chapterIndex);
  }
}

function presentAnimation(index, image) {
  if (phase === 'loading') {
    if (index !== Math.round(target)) return false;
    const bounds = tour.getBoundingClientRect();
    setPhase('ready', '', '');
    tour.dataset.cache = cacheStatus;
    redraw = true;
    updateMode(false);
    if (scrollEnabled && bounds.top <= 0 && bounds.bottom > 0) {
      window.scrollTo({ top: window.scrollY + bounds.top + index / lastFrame * scrollDistance(), behavior: 'instant' });
    }
  }
  if (phase !== 'ready') return false;
  drawFrame({ index, image });
  return true;
}

const chapterButtons = chapters.map((chapter, index) => {
  chapter.frame = Math.round(chapter.at * lastFrame);
  chapter.number = String(index + 1).padStart(2, '0');
  const button = document.createElement('button');
  const number = document.createElement('span');
  button.type = 'button';
  number.textContent = chapter.number;
  number.setAttribute('aria-hidden', 'true');
  button.append(number, chapter.name);
  button.addEventListener('click', () => jumpTo(chapter.frame));
  chapterNav.append(button);
  return button;
});

function scrollDistance() {
  return Math.max(1, tour.offsetHeight - stage.offsetHeight);
}

function jumpTo(position) {
  if (scrollEnabled) {
    const top = window.scrollY + tour.getBoundingClientRect().top;
    window.scrollTo({ top: top + position / lastFrame * scrollDistance(), behavior: 'instant' });
  }
  updateFrame(position);
}

function syncScroll(schedule = true) {
  if (!scrollEnabled) return;
  const progress = -tour.getBoundingClientRect().top / scrollDistance();
  updateFrame(Math.max(0, Math.min(lastFrame, progress * lastFrame)), schedule);
}

function scheduleScroll() {
  readScroll = true;
  scheduleRender();
}

function updateMode(sync = true) {
  scrollEnabled = phase === 'ready' && (!reducedMotion.matches || motionOverride);
  scrollToggle.hidden = phase !== 'ready' || !reducedMotion.matches;
  scrollToggle.setAttribute('aria-pressed', String(motionOverride));
  tour.classList.toggle('is-scrollable', scrollEnabled);
  if (sync) syncScroll();
}

function updateFrame(position, schedule = true) {
  target = position;
  const frame = Math.round(target);
  if (frame === uiFrame) return;
  uiFrame = frame;
  const progress = Math.round(frame / lastFrame * 100) + '%';
  timeline.value = frame;
  timeline.style.setProperty('--position', progress);
  timeline.setAttribute('aria-valuetext', progress);
  percent.textContent = progress;

  const index = chapters.findLastIndex(chapter => frame >= chapter.frame);
  if (index !== currentChapter) {
    const animate = currentChapter >= 0 && !reducedMotion.matches;
    const chapter = chapters[index];
    currentChapter = index;
    document.querySelector('#chapter').textContent = chapter.number + ' / ' + chapter.name;
    document.querySelector('#headline').textContent = chapter.title;
    document.querySelector('#description').textContent = chapter.copy;
    document.querySelector('#feature-title').textContent = chapter.feature;
    document.querySelector('#feature-copy').textContent = chapter.detail;
    chapterButtons.forEach((button, i) => {
      if (index === i) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    previous.disabled = index === 0;
    next.disabled = index === chapters.length - 1;
    if (phase !== 'ready' && (index > 0 || displayed >= 0)) showStill(index);
    if (animate) {
      transition?.cancel();
      transition = story.animate(
        [{ opacity: .65, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 240, easing: 'ease-out' }
      );
    }
  }
  if (phase === 'loading' || phase === 'ready') {
    if (schedule) videoRenderer.request(frame);
  }
}

function scheduleRender() {
  if (!renderRequest) renderRequest = requestAnimationFrame(render);
}

function render() {
  renderRequest = 0;
  if (readScroll) {
    readScroll = false;
    syncScroll(false);
  }
  if (phase === 'ready') {
    if (redraw) videoRenderer.redraw(displayed);
    videoRenderer.request(Math.round(target));
  } else if (redraw && displayedImage) {
    drawFrame({ index: displayed, image: displayedImage });
  }
}

function drawFrame({ index, image }) {
  if (redraw || !outputSize) {
    const bounds = preview.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const scale = Math.min(devicePixelRatio || 1, dprLimit);
    const width = Math.min(sourceWidth, Math.ceil(Math.max(bounds.width, bounds.height * sourceAspect) * scale));
    outputSize = { width, height: Math.round(width / sourceAspect) };
  }
  const { width, height } = outputSize;
  if (preview.width !== width || preview.height !== height) {
    preview.width = width;
    preview.height = height;
  }
  previewContext.drawImage(image, 0, 0, width, height);
  preview.dataset.frame = index;
  preview.dataset.sourceWidth = image.videoWidth || image.width;
  preview.dataset.sourceHeight = image.videoHeight || image.height;
  preview.dataset.renderer = phase === 'ready' ? 'video' : 'still';
  displayed = index;
  displayedImage = phase === 'ready' ? undefined : image;
  redraw = false;
}

tourObserver.observe(stage);
loadButton.addEventListener('click', () => startAnimation(true));
stillsButton.addEventListener('click', showStills);
new ResizeObserver(() => {
  redraw = true;
  scheduleRender();
}).observe(preview);
experienceLinks.forEach(link => {
  link.addEventListener('click', discoverTour, { once: true });
});
window.addEventListener('scroll', scheduleScroll, { passive: true });
window.addEventListener('resize', () => {
  redraw = true;
  scheduleRender();
  scheduleScroll();
});
reducedMotion.addEventListener('change', () => updateMode());
scrollToggle.addEventListener('click', () => {
  motionOverride = !motionOverride;
  updateMode();
});
timeline.addEventListener('input', () => jumpTo(Number(timeline.value)));
previous.addEventListener('click', () => jumpTo(chapters[currentChapter - 1].frame));
next.addEventListener('click', () => jumpTo(chapters[currentChapter + 1].frame));
updateFrame(0);
updateMode();

document.querySelector('#form').addEventListener('submit', event => {
  event.preventDefault();
  document.querySelector('#notice').textContent = 'Demo only — no information has been submitted.';
});
