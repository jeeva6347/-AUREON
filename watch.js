const chapters=[
{at:0,name:'Silhouette',title:'Time, refined.',copy:'A sculpted silhouette emerges from the darkness.',feature:'The exterior',detail:'Polished metal, warm gold-tone accents and a textured black strap.'},
{at:.27,name:'Crystal',title:'Beyond the surface.',copy:'The transparent cover lifts away from the face.',feature:'The crystal',detail:'A curved transparent surface frames the open-worked dial.'},
{at:.46,name:'Movement',title:'Precision, exposed.',copy:'Discover the intricate forms within the skeleton-inspired design.',feature:'The mechanism',detail:'Interlocking gold-tone gears, metallic bridges and jewel-like accents.'},
{at:.67,name:'Assembly',title:'Every detail aligned.',copy:'Separated elements return toward the watch face.',feature:'The assembly',detail:'Layered components converge to restore the distinctive silhouette.'},
{at:.86,name:'Signature',title:'The art of time.',copy:'A final encounter with light, texture and form.',feature:'The signature',detail:'AUREON branding, sculpted hands and a rich black-and-gold palette.'}];

const tour = document.querySelector('.tour');
const stage = document.querySelector('.stage');
const experienceLinks = document.querySelectorAll('a[href="#experience"]');
const video = document.querySelector('#watch');
const status = document.querySelector('#status');
const preview = document.querySelector('#watch-preview');
const timeline = document.querySelector('#scrub');
const percent = document.querySelector('#percent');
const chapterNav = document.querySelector('.chapter-nav');
const story = document.querySelector('.story-copy');
const previous = document.querySelector('#prev');
const next = document.querySelector('#next');
const scrollMode = matchMedia('(min-height: 571px) and (prefers-reduced-motion: no-preference)');
const lastFrame = Number(timeline.max);
const fps = 24;
let frame = -1;
let requestedFrame;
let seekTimeout;
let videoRecovery;
let previewTimeout;
let waitingForFrame = false;
const previewFrames = new Map();
let currentChapter = -1;
let scrollUpdate = 0;
let transition;

const videoObserver = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.intersectionRatio >= .25)) prepareVideo();
}, { threshold: .25 });

function prepareVideo() {
  if (video.hasAttribute('src')) return;
  videoObserver.disconnect();
  video.preload = 'auto';
  video.src = video.dataset.src;
  seekTimeout = setTimeout(recoverVideo, 5000);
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
  prepareVideo();
  if (scrollMode.matches) {
    const top = window.scrollY + tour.getBoundingClientRect().top;
    window.scrollTo({ top: top + position / lastFrame * scrollDistance(), behavior: 'instant' });
  }
  updateFrame(position);
}

function syncScroll() {
  scrollUpdate = 0;
  if (!scrollMode.matches) return;
  const progress = -tour.getBoundingClientRect().top / scrollDistance();
  updateFrame(Math.max(0, Math.min(lastFrame, Math.round(progress * lastFrame))));
}

function scheduleScroll() {
  if (!scrollUpdate) scrollUpdate = requestAnimationFrame(syncScroll);
}

function updateMode() {
  tour.classList.toggle('is-scrollable', scrollMode.matches);
  syncScroll();
}

function updateFrame(position) {
  if (position === frame) return;
  frame = position;
  const progress = Math.round(frame / lastFrame * 100) + '%';
  timeline.value = frame;
  timeline.style.setProperty('--position', progress);
  timeline.setAttribute('aria-valuetext', progress);
  percent.textContent = progress;

  const index = chapters.findLastIndex(chapter => frame >= chapter.frame);
  if (index !== currentChapter) {
    const animate = currentChapter >= 0 && scrollMode.matches;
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
  seekFrame();
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.seeking) {
    if (waitingForFrame) showPreview();
    else if (!previewTimeout) previewTimeout = setTimeout(showPreview, 150);
  }
}

async function showPreview() {
  previewTimeout = undefined;
  if (!video.hasAttribute('src')) return;
  waitingForFrame = true;
  const index = Math.round(frame / 30);
  if (!previewFrames.has(index)) {
    const image = new Image();
    image.src = 'assets/watch-frames/' + index + '.webp';
    previewFrames.set(index, image.decode().then(() => image.src));
  }
  try {
    const url = await previewFrames.get(index);
    if (waitingForFrame && index === Math.round(frame / 30)) {
      preview.src = url;
      preview.hidden = false;
    }
  } catch {
    previewFrames.delete(index);
  }
}

function seekFrame() {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.seeking || video.error) return;
  if (frame === requestedFrame) return;
  if (requestedFrame === undefined && frame === 0) {
    requestedFrame = 0;
    return;
  }
  requestedFrame = frame;
  // Seek inside the frame to avoid landing on its preceding timestamp boundary.
  video.currentTime = (frame + .25) / fps;
  seekTimeout = setTimeout(recoverVideo, 1800);
}

async function recoverVideo() {
  if (videoRecovery) {
    status.textContent = 'The watch animation is still loading.';
    return;
  }
  status.textContent = 'Loading the watch animation…';
  // A complete local copy lets the decoder seek without another range request.
  videoRecovery = fetch(video.dataset.src)
    .then(response => {
      if (!response.ok) throw new Error('Watch video request failed');
      return response.blob();
    })
    .then(blob => {
      const url = URL.createObjectURL(blob);
      requestedFrame = undefined;
      video.src = url;
      window.addEventListener('pagehide', event => {
        if (!event.persisted) URL.revokeObjectURL(url);
      }, { once: true });
    });
  try {
    await videoRecovery;
  } catch {
    videoRecovery = undefined;
    status.textContent = 'Showing watch previews.';
  }
}

function frameReady() {
  clearTimeout(seekTimeout);
  status.textContent = '';
  seekFrame();
  if (!video.seeking && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    clearTimeout(previewTimeout);
    previewTimeout = undefined;
    waitingForFrame = false;
    preview.hidden = true;
  }
}

video.addEventListener('loadeddata', frameReady);
video.addEventListener('seeked', frameReady);
video.addEventListener('error', () => {
  clearTimeout(seekTimeout);
  if (!videoRecovery) recoverVideo();
  else status.textContent = 'Showing watch previews.';
});
videoObserver.observe(stage);
experienceLinks.forEach(link => {
  link.addEventListener('pointerenter', prepareVideo, { once: true });
  link.addEventListener('focus', prepareVideo, { once: true });
  link.addEventListener('click', prepareVideo, { once: true });
});
window.addEventListener('scroll', scheduleScroll, { passive: true });
window.addEventListener('resize', scheduleScroll);
scrollMode.addEventListener('change', updateMode);
timeline.addEventListener('input', () => jumpTo(Number(timeline.value)));
previous.addEventListener('click', () => jumpTo(chapters[currentChapter - 1].frame));
next.addEventListener('click', () => jumpTo(chapters[currentChapter + 1].frame));
updateFrame(0);
updateMode();

document.querySelector('#form').addEventListener('submit', event => {
  event.preventDefault();
  document.querySelector('#notice').textContent = 'Demo only — no information has been submitted.';
});
