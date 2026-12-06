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
const loadButton = document.querySelector('#watch-load');
const status = document.querySelector('#watch-status');
const quickRenderer = new WatchVideoRenderer(presentQuick, quickFailed);
const fullRenderer = new WatchVideoRenderer(presentFull, fullFailed);
const stills = new Map();
let target = 0;
let renderRequest = 0;
let scrollEnabled = false;
let motionOverride = false;
let currentChapter = -1;
let transition;
let readScroll = false;
let uiFrame = -1;
let phase = 'idle';
let loadTask;

const tourObserver = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.isIntersecting)) discoverTour();
}, { rootMargin: '160px' });

function discoverTour() {
  tourObserver.disconnect();
  if (phase !== 'idle') return;
  if (navigator.connection?.saveData || matchMedia('(prefers-reduced-data: reduce)').matches) {
    showStatic('Data Saver is on');
  } else {
    startAnimation();
  }
}

function setPhase(nextPhase, message = '') {
  phase = nextPhase;
  tour.dataset.state = nextPhase;
  status.textContent = message;
  loadButton.hidden = nextPhase !== 'static';
  timeline.disabled = nextPhase === 'idle' || nextPhase === 'static';
}

async function prepareClip(cache, asset, renderer, signal, cached) {
  const blob = cached || await downloadWatch(asset, signal);
  await renderer.open(blob, signal, asset.frames);
  if (!cached) saveWatchCache(cache, asset, blob);
}

async function startAnimation() {
  if (loadTask) return;
  const task = loadTask = new AbortController();
  const { signal } = task;
  const position = target;
  setPhase('starting', 'Preparing animation');
  updateMode(false);
  if (position > 0 && scrollEnabled) jumpTo(position);
  try {
    const cache = await openWatchCache();
    const full = await readWatchCache(cache, watchAsset);
    if (signal.aborted) return;
    if (!full) {
      try {
        const quick = await readWatchCache(cache, quickWatchAsset);
        await prepareClip(cache, quickWatchAsset, quickRenderer, signal, quick);
        requestFrame();
      } catch (error) {
        if (signal.aborted) return;
        quickFailed();
      }
    }
    await prepareClip(cache, watchAsset, fullRenderer, signal, full);
    requestFrame();
  } catch (error) {
    if (!signal.aborted) {
      console.warn('AUREON watch animation unavailable', error);
      fullFailed();
    }
  } finally {
    if (loadTask === task) loadTask = undefined;
  }
}

function showStatic(message) {
  loadTask?.abort();
  loadTask = undefined;
  quickRenderer.reset();
  fullRenderer.reset();
  setPhase('static', message);
  updateMode(false);
  showStill(currentChapter);
}

function quickFailed() {
  quickRenderer.reset();
  if (phase === 'preview') setPhase('starting', 'Preparing animation');
}

function fullFailed() {
  fullRenderer.reset();
  if (phase === 'preview') {
    status.textContent = '';
  } else {
    showStatic('Explore the chapter stills');
  }
}

function requestFrame() {
  if (phase === 'idle' || phase === 'static') return;
  const index = Math.round(target);
  fullRenderer.request(index);
  if (phase !== 'ready') {
    quickRenderer.request(index === lastFrame ? 30 : Math.round(index / 8));
  }
}

function presentQuick(index, image) {
  if (phase === 'ready' || phase === 'static') return false;
  if (phase === 'starting') setPhase('preview', 'Full animation loading in the background');
  drawFrame(index === 30 ? lastFrame : index * 8, image, 'preview');
  return true;
}

function presentFull(index, image) {
  if (phase !== 'ready') {
    if (phase === 'static' || index !== Math.round(target)) return false;
    setPhase('ready');
    quickRenderer.reset();
  }
  drawFrame(index, image, 'video');
  return true;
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
    if ((phase === 'static' || phase === 'starting') && currentChapter === chapterIndex) {
      drawFrame(chapters[chapterIndex].frame, image, 'still');
    }
  } catch {
    stills.delete(chapterIndex);
  }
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
  const active = phase !== 'idle' && phase !== 'static';
  scrollEnabled = active && (!reducedMotion.matches || motionOverride);
  scrollToggle.hidden = !active || !reducedMotion.matches;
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
    if (phase === 'static' || phase === 'starting' && index > 0) showStill(index);
    if (animate) {
      transition?.cancel();
      transition = story.animate(
        [{ opacity: .65, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 240, easing: 'ease-out' }
      );
    }
  }
  if (schedule) requestFrame();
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
  requestFrame();
}

function drawFrame(index, image, renderer) {
  previewContext.drawImage(image, 0, 0, preview.width, preview.height);
  preview.dataset.frame = index;
  preview.dataset.sourceWidth = image.videoWidth || image.width;
  preview.dataset.sourceHeight = image.videoHeight || image.height;
  preview.dataset.renderer = renderer;
}

tourObserver.observe(stage);
loadButton.addEventListener('click', startAnimation);
experienceLinks.forEach(link => {
  link.addEventListener('click', discoverTour, { once: true });
});
window.addEventListener('scroll', scheduleScroll, { passive: true });
window.addEventListener('resize', scheduleScroll);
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
if (location.hash === '#experience') discoverTour();

document.querySelector('#form').addEventListener('submit', event => {
  event.preventDefault();
  document.querySelector('#notice').textContent = 'Demo only — no information has been submitted.';
});
