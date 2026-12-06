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
const cache = new WatchFrameCache(scheduleRender);
const videoRenderer = new WatchVideoRenderer({
  onReady: scheduleRender,
  getDisplayed: () => displayed,
  onFrame: (index, image) => drawFrame({ index, image }),
  onActivate: () => {
    preview.dataset.renderer = 'video';
    cache.suspend();
    if (redraw) videoRenderer.redraw(displayed);
    videoRenderer.request(Math.round(target));
  },
  onFallback: () => {
    preview.dataset.renderer = 'frames';
    cache.resume();
    queueFrames();
    scheduleRender();
  },
});
let target = 0;
let displayed = -1;
let lastInput;
let scrollDirection = 1;
let scrollVelocity = 0;
let framesPrepared = false;
let redraw = false;
let outputSize;
let renderRequest = 0;
let scrollEnabled = false;
let motionOverride = false;
let currentChapter = -1;
let readScroll = false;
let uiFrame = -1;
let transition;

const frameObserver = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.intersectionRatio >= .15)) prepareFrames();
}, { threshold: .15 });

function prepareFrames() {
  if (framesPrepared) return;
  framesPrepared = true;
  frameObserver.disconnect();
  cache.prepare();
  videoRenderer.prepare();
  queueFrames();
  scheduleRender();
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
  prepareFrames();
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

function updateMode() {
  scrollEnabled = !reducedMotion.matches || motionOverride;
  scrollToggle.hidden = !reducedMotion.matches;
  scrollToggle.setAttribute('aria-pressed', String(motionOverride));
  tour.classList.toggle('is-scrollable', scrollEnabled);
  syncScroll();
}

function updateFrame(position, schedule = true) {
  const now = performance.now();
  const delta = position - target;
  if (delta) {
    scrollDirection = Math.sign(delta);
    scrollVelocity = Math.abs(delta) / Math.max(20, now - (lastInput ?? now - 20));
    lastInput = now;
  }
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
    if (animate) {
      transition?.cancel();
      transition = story.animate(
        [{ opacity: .65, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 240, easing: 'ease-out' }
      );
    }
  }
  queueFrames();
  if (schedule) {
    if (videoRenderer.state === 'active') videoRenderer.request(frame);
    else scheduleRender();
  }
}

function queueFrames() {
  if (!framesPrepared || videoRenderer.state === 'active') return;
  const goal = Math.round(target);
  const direction = scrollDirection;
  const lead = Math.max(2, Math.min(18, Math.round(scrollVelocity * 85)));
  cache.prioritize([
    goal, goal + direction * lead, goal + direction * 2,
    goal + direction, goal - direction,
    goal + direction * 4, goal - direction * 2,
  ].filter(index => index >= 0 && index <= lastFrame));
}

function scheduleRender() {
  if (!renderRequest && (readScroll || framesPrepared)) renderRequest = requestAnimationFrame(render);
}

function render() {
  renderRequest = 0;
  if (readScroll) {
    readScroll = false;
    syncScroll(false);
  }
  if (!framesPrepared) return;
  const wanted = Math.round(target);
  if (videoRenderer.state === 'active') {
    if (redraw) videoRenderer.redraw(displayed);
    videoRenderer.request(wanted);
    return;
  }
  const candidate = cache.closest(wanted);
  if (candidate && (displayed < 0 || Math.abs(candidate.index - wanted) < Math.abs(displayed - wanted))) {
    drawFrame(candidate);
  } else if (redraw && cache.frames.has(displayed)) {
    drawFrame({ index: displayed, image: cache.frames.get(displayed) });
  }
  if (videoRenderer.state === 'priming' && displayed >= 0) videoRenderer.request(displayed);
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
  preview.dataset.renderer = videoRenderer.state === 'active' ? 'video' : 'frames';
  displayed = index;
  cache.displayed = index;
  redraw = false;
}

frameObserver.observe(stage);
new ResizeObserver(() => {
  redraw = true;
  scheduleRender();
}).observe(preview);
experienceLinks.forEach(link => {
  link.addEventListener('pointerenter', prepareFrames, { once: true });
  link.addEventListener('focus', prepareFrames, { once: true });
  link.addEventListener('click', prepareFrames, { once: true });
});
window.addEventListener('scroll', scheduleScroll, { passive: true });
window.addEventListener('resize', () => {
  redraw = true;
  scheduleRender();
  scheduleScroll();
});
reducedMotion.addEventListener('change', updateMode);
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
