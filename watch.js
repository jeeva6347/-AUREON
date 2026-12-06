const chapters=[
{at:0,name:'Silhouette',title:'Time, refined.',copy:'A sculpted silhouette emerges from the darkness.',feature:'The exterior',detail:'Polished metal, warm gold-tone accents and a textured black strap.'},
{at:.27,name:'Crystal',title:'Beyond the surface.',copy:'The transparent cover lifts away from the face.',feature:'The crystal',detail:'A curved transparent surface frames the open-worked dial.'},
{at:.46,name:'Movement',title:'Precision, exposed.',copy:'Discover the intricate forms within the skeleton-inspired design.',feature:'The mechanism',detail:'Interlocking gold-tone gears, metallic bridges and jewel-like accents.'},
{at:.67,name:'Assembly',title:'Every detail aligned.',copy:'Separated elements return toward the watch face.',feature:'The assembly',detail:'Layered components converge to restore the distinctive silhouette.'},
{at:.86,name:'Signature',title:'The art of time.',copy:'A final encounter with light, texture and form.',feature:'The signature',detail:'AUREON branding, sculpted hands and a rich black-and-gold palette.'}];

const tour = document.querySelector('.tour');
const stage = document.querySelector('.stage');
const experienceLinks = document.querySelectorAll('a[href="#experience"]');
const status = document.querySelector('#status');
const preview = document.querySelector('#watch-preview');
const previewContext = preview.getContext('2d');
const detail = document.querySelector('#watch-detail');
const timeline = document.querySelector('#scrub');
const percent = document.querySelector('#percent');
const chapterNav = document.querySelector('.chapter-nav');
const story = document.querySelector('.story-copy');
const previous = document.querySelector('#prev');
const next = document.querySelector('#next');
const scrollToggle = document.querySelector('#scroll-toggle');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const lastFrame = Number(timeline.max);
const motionFrameCount = 120;
const framesPerSheet = 8;
let frame = -1;
let framesPrepared = false;
let sheetLayout;
let drawnFrame = -1;
let drawnImage;
let scrollDirection = 1;
let loadingDetailSheet = false;
const detailSheets = new Map();
const unavailableSheets = new Set();
let scrollEnabled = false;
let motionOverride = false;
let detailTimer;
let idleTimer;
let moving = false;
let detailIndex = -1;
let shownDetail = -1;
const detailFrames = new Map();
let currentChapter = -1;
let scrollUpdate = 0;
let transition;

const frameObserver = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.intersectionRatio >= .15)) prepareFrames();
}, { threshold: .15 });

function prepareFrames() {
  if (framesPrepared) return;
  framesPrepared = true;
  frameObserver.disconnect();
  updatePreview();

  loadSheet('assets/watch-preview.webp', 6, 3, 17).catch(() => {});
  loadSheet('assets/watch-scroll.webp', 12, 10, motionFrameCount)
    .catch(() => {})
    .then(() => loadSheet('assets/watch-scroll-detailed.webp', 12, 10, motionFrameCount, 'low'))
    .catch(() => {
      if (!sheetLayout) status.textContent = 'Use the chapter buttons to explore watch details.';
    });
}

async function loadSheet(path, columns, rows, count, priority = 'auto') {
  const image = new Image();
  image.fetchPriority = priority;
  image.src = path;
  await image.decode();
  if (sheetLayout && count < sheetLayout.count) return;
  sheetLayout = { image, columns, rows, count };
  updatePreview();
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

function syncScroll() {
  scrollUpdate = 0;
  if (!scrollEnabled) return;
  const progress = -tour.getBoundingClientRect().top / scrollDistance();
  updateFrame(Math.max(0, Math.min(lastFrame, Math.round(progress * lastFrame))));
}

function scheduleScroll() {
  if (!scrollUpdate) scrollUpdate = requestAnimationFrame(syncScroll);
}

function updateMode() {
  scrollEnabled = !reducedMotion.matches || motionOverride;
  scrollToggle.hidden = !reducedMotion.matches;
  scrollToggle.setAttribute('aria-pressed', String(motionOverride));
  tour.classList.toggle('is-scrollable', scrollEnabled);
  syncScroll();
}

function updateFrame(position) {
  if (position === frame) return;
  scrollDirection = Math.sign(position - frame);
  frame = position;
  if (framesPrepared) {
    moving = true;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      moving = false;
      updatePreview();
    }, 230);
  }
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
  updatePreview();
}

function updatePreview() {
  const detailFrame = Math.round(frame / 30);
  const stillPosition = Math.min(lastFrame, detailFrame * 30);
  // A sharp still must never pull the watch back to an earlier scroll position.
  const matchesPosition = Math.abs(frame - stillPosition) <= 2;
  updateDetail(moving || (sheetLayout && !matchesPosition) ? -1 : detailFrame);
  if (!sheetLayout || !previewContext) return;
  const index = Math.round(frame / lastFrame * (motionFrameCount - 1));
  const group = Math.floor(index / framesPerSheet);
  const highDetail = detailSheets.get(group);
  const layout = highDetail || sheetLayout;
  const tile = highDetail ? index % framesPerSheet : Math.round(frame / lastFrame * (layout.count - 1));

  if (highDetail) {
    // Keep the active group in memory and warm the next group in the scroll direction.
    detailSheets.delete(group);
    detailSheets.set(group, highDetail);
    loadDetailSheet(group + scrollDirection, 'low');
  } else {
    loadDetailSheet(group, 'high');
  }

  if (drawnImage !== layout.image || drawnFrame !== tile) drawTile(layout, tile);
  preview.dataset.frame = index;
  preview.dataset.frameCount = highDetail ? motionFrameCount : layout.count;
}

function drawTile({ image, columns, rows }, tile) {
  const width = image.naturalWidth / columns;
  const height = image.naturalHeight / rows;
  if (preview.width !== width || preview.height !== height) {
    preview.width = width;
    preview.height = height;
  }
  previewContext.drawImage(image, (tile % columns) * width, Math.floor(tile / columns) * height, width, height, 0, 0, width, height);
  drawnImage = image;
  drawnFrame = tile;
}

async function loadDetailSheet(group, priority) {
  if (loadingDetailSheet || group < 0 || group >= motionFrameCount / framesPerSheet
      || detailSheets.has(group) || unavailableSheets.has(group)) return;
  loadingDetailSheet = true;
  const image = new Image();
  image.fetchPriority = priority;
  image.src = 'assets/watch-detail-sheets/' + group + '.webp';
  try {
    await image.decode();
    detailSheets.set(group, { image, columns: 4, rows: 2 });
    if (detailSheets.size > 3) detailSheets.delete(detailSheets.keys().next().value);
  } catch {
    unavailableSheets.add(group);
  } finally {
    loadingDetailSheet = false;
  }
  updatePreview();
}

function updateDetail(index) {
  if (!framesPrepared || index === detailIndex) return;
  clearTimeout(detailTimer);
  detailIndex = index;
  detail.hidden = index < 0 || shownDetail !== index;
  if (index >= 0 && detail.hidden) {
    // Let the lightweight preview handle continuous scrolling.
    detailTimer = setTimeout(() => showDetail(index), 160);
  }
}

async function showDetail(index) {
  if (!detailFrames.has(index)) {
    const image = new Image();
    image.fetchPriority = 'high';
    image.src = 'assets/watch-frames/' + index + '.webp';
    detailFrames.set(index, image.decode().then(() => image.src));
  }
  try {
    const url = await detailFrames.get(index);
    if (index === detailIndex) {
      detail.src = url;
      shownDetail = index;
      detail.hidden = false;
    }
  } catch {
    detailFrames.delete(index);
  }
}

frameObserver.observe(stage);
experienceLinks.forEach(link => {
  link.addEventListener('pointerenter', prepareFrames, { once: true });
  link.addEventListener('focus', prepareFrames, { once: true });
  link.addEventListener('click', prepareFrames, { once: true });
});
window.addEventListener('scroll', scheduleScroll, { passive: true });
window.addEventListener('resize', scheduleScroll);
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
