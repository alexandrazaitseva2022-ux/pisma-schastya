
const cover = document.querySelector('#cover');
const invitation = document.querySelector('#invitation');
const names = document.querySelector('#names');
const openButton = document.querySelector('.open-envelope');
const skipButton = document.querySelector('.skip');
const scrollHint = names.querySelector('.scroll-hint');
const arrow = names.querySelector('.arrow-ink');
const light = document.querySelector('#letter-light');
const glow = light.querySelector('.letter-glow');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const music = document.querySelector('#background-music');
const musicToggle = document.querySelector('.music-toggle');
let opening = false;
let entering = false;
let namesReadyAt = 0;
let idleTimer;

const musicLevel = .15;
const fadeInSeconds = 11;
const fadeOutSeconds = 9;
let musicContext;
let musicGain;

function updateMusicLevel() {
  const attack = Math.min(1, music.currentTime / fadeInSeconds);
  // A server without byte ranges may report Infinity until the stream ends.
  const duration = Number.isFinite(music.duration) ? music.duration : Number(music.dataset.duration);
  const release = Math.max(0, Math.min(1, (duration - music.currentTime) / fadeOutSeconds));
  const fadeIn = attack * attack * (3 - 2 * attack);
  const fadeOut = release * release * (3 - 2 * release);
  const gentleAttack = fadeIn * (.3 + .7 * fadeIn);
  const level = musicLevel * Math.min(gentleAttack, fadeOut);
  if (musicGain) {
    const now = musicContext.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setTargetAtTime(level, now, .085);
  } else {
    music.volume = level;
  }
}

function playMusic() {
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (AudioEngine && !musicContext) {
    try {
      musicContext = new AudioEngine();
      const gain = musicContext.createGain();
      gain.gain.value = 0;
      gain.connect(musicContext.destination);
      musicContext.createMediaElementSource(music).connect(gain);
      music.volume = 1;
      musicGain = gain;
    } catch {
      // The audio element can still play if Web Audio is unavailable.
    }
  }
  if (musicGain && musicContext.state !== 'running') musicContext.resume().catch(() => {});
  updateMusicLevel();
  music.play().catch(updateMusicToggle);
}

function updateMusicToggle() {
  const playing = !music.paused && !music.ended;
  musicToggle.textContent = playing ? 'Выключить музыку' : 'Включить музыку';
}

for (const event of ['timeupdate', 'playing', 'durationchange', 'seeking']) {
  music.addEventListener(event, updateMusicLevel);
}
for (const event of ['play', 'pause', 'ended', 'error']) {
  music.addEventListener(event, updateMusicToggle);
}
musicToggle.addEventListener('click', () => {
  if (music.paused || music.ended) playMusic();
  else music.pause();
});

async function decodeImages(container) {
  const images = [...container.querySelectorAll('img')];
  const result = await Promise.allSettled(images.map(image => image.decode()));
  return result.every(image => image.status === 'fulfilled');
}

const coverImages = decodeImages(cover);
const namesImages = decodeImages(names);

coverImages.then(loaded => {
  cover.classList.toggle('cover-animate', loaded && !reduceMotion.matches && !opening && !entering);
  cover.classList.remove('cover-preparing');
  if (loaded && !opening && !entering) {
    music.preload = 'metadata';
    music.load();
  }
});

function scheduleArrow() {
  clearTimeout(idleTimer);
  arrow.classList.remove('arrow-nudge');
  if (invitation.hidden || entering || reduceMotion.matches) return;
  const delay = Math.max(1750, namesReadyAt - performance.now() + 120);
  idleTimer = setTimeout(() => {
    const hint = scrollHint.getBoundingClientRect();
    if (hint.top < innerHeight - 8 && hint.bottom > 8) arrow.classList.add('arrow-nudge');
  }, delay);
}

async function showNames(fromLight = false) {
  if (entering || cover.hidden) return;
  entering = true;
  await namesImages;
  const animate = !reduceMotion.matches;
  const hasFlash = fromLight && animate;
  const fadeDuration = 620;
  const afterLight = hasFlash ? fadeDuration + 160 : 0;
  cover.hidden = true;
  invitation.hidden = false;
  window.scrollTo({ top: 0, behavior: 'instant' });
  document.querySelector('#couple').focus({ preventScroll: true });
  previousScroll = scrollY;
  requestScrollFrame();

  if (hasFlash) {
    names.style.setProperty('--names-heading-pause', fadeDuration + 30 + 'ms');
    names.style.setProperty('--names-pause', afterLight + 'ms');
  }
  if (animate) names.classList.add('names-animate');
  namesReadyAt = performance.now() + (animate ? 4610 + afterLight : 0);

  if (hasFlash) {
    const fadeLight = light.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: fadeDuration,
      easing: 'cubic-bezier(.27,.12,.27,1)',
      fill: 'forwards',
    });
    await Promise.allSettled([fadeLight.finished]);
    light.classList.remove('light-spreads');
    fadeLight.cancel();
  } else {
    light.classList.remove('light-spreads');
  }
  entering = false;
  scheduleArrow();
}

async function startOpening() {
  if (opening || entering || cover.hidden) return;
  opening = true;
  playMusic();
  openButton.disabled = true;
  skipButton.disabled = true;
  if (reduceMotion.matches || !(await coverImages)) {
    await showNames();
    return;
  }
  await namesImages;
  if (reduceMotion.matches) {
    await showNames();
    return;
  }
  const coverBounds = cover.getBoundingClientRect();
  const origin = (coverBounds.top + coverBounds.height * .57) / innerHeight * 100;
  light.style.setProperty('--origin-y', Math.min(93, Math.max(12, origin)) + '%');
  cover.classList.add('letter-opening');
  light.classList.add('light-spreads');
  await Promise.allSettled(glow.getAnimations().map(animation => animation.finished));
  await showNames(true);
}

openButton.addEventListener('click', startOpening);
skipButton.addEventListener('click', () => {
  if (!opening) showNames();
});

const routeArea = document.querySelector('.route-area');
const routeGraphic = routeArea.querySelector('.route');
const route = document.querySelector('#heart-route');
const heart = document.querySelector('#travel-heart');
const cutout = document.querySelector('#heart-cutout');
const heartFill = heart.querySelector('.heart-fill');
const week = document.querySelector('#calendar-week');
const heartHome = [109, 625];
const routeHeight = routeGraphic.viewBox.baseVal.height;
let routeSamples;
let routeAnchors;
let previousHeartPosition;
let scheduledHeartFrame = null;
let lastHeartFrame = 0;
let displayedHeartY = null;
let targetHeartY = null;

function moveHeart(x, y, scale = 1, fill = 0) {
  const transform = 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ') scale(' + scale.toFixed(3) + ')';
  if (transform === previousHeartPosition) return;
  heart.setAttribute('transform', transform);
  cutout.setAttribute('transform', transform);
  heartFill.setAttribute('fill-opacity', fill.toFixed(3));
  previousHeartPosition = transform;
}

function sampleRoute() {
  const length = route.getTotalLength();
  const segments = Math.ceil(length / 3);
  return Array.from({ length: segments + 1 }, (_, step) => route.getPointAtLength(length * step / segments));
}

function pointOnRoute(targetY) {
  // A fixed distance per scroll step keeps near-horizontal bends calm.
  let segment = 1;
  while (segment < routeAnchors.length - 1 && routeSamples[routeAnchors[segment]].y < targetY) segment++;
  const first = routeAnchors[segment - 1];
  const last = routeAnchors[segment];
  const length = routeSamples[last].y - routeSamples[first].y;
  const fraction = Math.max(0, Math.min(1, (targetY - routeSamples[first].y) / length));
  const index = first + (last - first) * fraction;
  const a = routeSamples[Math.floor(index)];
  const b = routeSamples[Math.min(Math.floor(index) + 1, last)];
  const mix = index % 1;
  return { x: a.x + (b.x - a.x) * mix, y: a.y + (b.y - a.y) * mix };
}

function drawHeart(positionY) {
  const start = routeSamples[0];
  if (positionY <= start.y) {
    moveHeart(...heartHome);
    return;
  }

  const point = pointOnRoute(positionY);
  const departure = Math.min(1, (positionY - start.y) / 86);
  const eased = departure * departure * (3 - 2 * departure);
  const scale = 1 - .24 * eased;
  const x = point.x + (heartHome[0] - start.x) * (1 - eased);
  const y = point.y + (heartHome[1] - start.y) * (1 - eased);
  moveHeart(x, y, scale, .42 * eased);
}

function stopHeartFrame() {
  if (scheduledHeartFrame !== null) cancelAnimationFrame(scheduledHeartFrame);
  scheduledHeartFrame = null;
}

function followHeart(time) {
  const elapsed = Math.min(48, time - lastHeartFrame);
  lastHeartFrame = time;
  displayedHeartY += (targetHeartY - displayedHeartY) * (1 - Math.exp(-elapsed / 46));
  const settled = Math.abs(targetHeartY - displayedHeartY) < .32;
  if (settled) displayedHeartY = targetHeartY;
  drawHeart(displayedHeartY);
  scheduledHeartFrame = settled ? null : requestAnimationFrame(followHeart);
}

function updateHeart(height, fast, time) {
  if (reduceMotion.matches || !routeGraphic.classList.contains('route-visible')) {
    stopHeartFrame();
    displayedHeartY = null;
    moveHeart(...heartHome);
    return;
  }
  const area = routeArea.getBoundingClientRect();
  if (area.height === 0) return;
  if (!routeSamples) {
    routeSamples = sampleRoute();
    const boundaries = [844, 1544];
    routeAnchors = [0, ...boundaries.map(y => routeSamples.findIndex(point => point.y >= y)), routeSamples.length - 1];
  }
  const scrollPosition = (height * .54 - area.top) * routeHeight / area.height;
  targetHeartY = Math.max(routeSamples[0].y, Math.min(scrollPosition, routeSamples.at(-1).y));
  if (displayedHeartY === null || fast) {
    stopHeartFrame();
    displayedHeartY = targetHeartY;
    drawHeart(displayedHeartY);
  } else if (scheduledHeartFrame === null && displayedHeartY !== targetHeartY) {
    lastHeartFrame = time;
    scheduledHeartFrame = requestAnimationFrame(followHeart);
  }
}

const reveals = [...invitation.querySelectorAll('.reveal')].map(element => ({
  element,
  section: element.closest('section, footer'),
  started: null,
  immediate: false,
  dependency: null,
  keepOrder: false,
  gap: 0,
  stagger: 0,
  images: element instanceof HTMLImageElement ? [element] : [...element.querySelectorAll('img')],
}));
const revealByElement = new Map(reveals.map(record => [record.element, record]));
const eventByName = new Map(reveals.filter(({element}) => element.dataset.programEvent)
  .map(record => [record.element.dataset.programEvent, record]));
const drawings = reveals.filter(({element}) => element.dataset.programIcon);
let previousProgramStep;

for (const record of reveals) {
  const element = record.element;
  for (const image of record.images) {
    if (!image.complete) image.addEventListener('load', requestScrollFrame, { once: true });
  }
  let prerequisite;
  if (element.dataset.revealAfter) {
    prerequisite = document.getElementById(element.dataset.revealAfter);
    record.gap = Number(element.dataset.revealGap);
    record.keepOrder = true;
    if ('revealAfterInk' in element.dataset) {
      revealByElement.get(prerequisite).keepOrder = true;
      const inkLayers = prerequisite.matches('.calligraphy')
        ? [prerequisite] : [...prerequisite.querySelectorAll('.calligraphy')];
      const inkTimes = inkLayers.map(ink => {
        const style = getComputedStyle(ink);
        return parseFloat(style.getPropertyValue('--ink-start')) + parseFloat(style.getPropertyValue('--ink-duration'));
      });
      record.gap += Math.max(...inkTimes);
    }
  } else if (element.dataset.programEvent) {
    record.dependency = previousProgramStep;
    record.gap = previousProgramStep?.element.dataset.programIcon ? 810 : 300;
    record.keepOrder = true;
    previousProgramStep = record;
  } else if (element.dataset.programIcon) {
    record.dependency = eventByName.get(element.dataset.programIcon);
    record.gap = 335;
    record.keepOrder = true;
    previousProgramStep = record;
  } else if (element.classList.contains('figma-swatch')) {
    prerequisite = document.querySelector('#dress-intro');
    record.gap = 820;
    record.stagger = Number(element.style.getPropertyValue('--i')) * 100;
  } else if (element.id === 'dancing-pair') {
    prerequisite = document.querySelector('#next-day-note');
    record.gap = 710;
  } else if (element.id === 'reply-ink') {
    prerequisite = document.querySelector('#reply-heading');
    record.gap = 235;
  } else if (element.id === 'signature-ink') {
    prerequisite = record.section.querySelector('.figma-surface');
    record.gap = 310;
  } else if (element.id === 'signature-names') {
    prerequisite = document.querySelector('#signature-ink');
    record.gap = 1150;
  }
  if (prerequisite) record.dependency = revealByElement.get(prerequisite);
}

function showLayer(record, time, immediate, delay = 0) {
  if (immediate) record.element.classList.add('reveal-now');
  record.element.style.setProperty('--reveal-delay', delay + 'ms');
  record.element.classList.add('visible');
  record.started = time + delay;
  record.immediate = immediate;
}

function updateReveals(time, height, fast) {
  const atEnd = document.documentElement.scrollHeight - (scrollY + height) < 14;
  const lowerEdge = height - Math.min(155, height * .17);
  const enter = [];
  for (const record of reveals) {
    if (record.immediate || (record.started !== null && time - record.started > 1000)) continue;
    if (record.element.closest('[hidden]')) continue;
    const rect = record.element.getBoundingClientRect();
    if (!rect.height) continue;

    if (record.started !== null) {
      if (rect.bottom <= 0 || (fast && !record.keepOrder && rect.top < height)) showLayer(record, time, true);
      else if (record.started > time && rect.top >= height) {
        record.started = null;
        record.element.classList.remove('visible');
      }
      continue;
    }
    if (rect.bottom <= 0) {
      showLayer(record, time, true);
      continue;
    }
    const zone = atEnd && record.section.id === 'signature' ? height : lowerEdge;
    const visibleHeight = Math.min(rect.bottom, zone) - Math.max(rect.top, 0);
    const firstLines = Math.min(32, Math.max(6, rect.height * .22));
    if (visibleHeight >= firstLines && record.images.every(image => image.complete)) {
      enter.push({ record, top: rect.top });
    }
  }

  enter.sort((a, b) => a.top - b.top);
  const staged = new Map();
  for (const {record} of enter) {
    if (record.dependency) continue;
    const group = staged.get(record.section) ?? 0;
    const animateDirect = fast && !record.keepOrder;
    if (animateDirect) record.element.classList.add('reveal-direct');
    showLayer(record, time, false, animateDirect ? 0 : Math.min(group, 3) * 98);
    staged.set(record.section, group + 1);
  }
  const eligible = new Set(enter.map(({record}) => record));
  function scheduleDependent(record) {
    if (!record.dependency || record.started !== null || !eligible.has(record)) return;
    const prerequisite = record.dependency;
    if (prerequisite.started === null) scheduleDependent(prerequisite);
    if (prerequisite.started === null) return;

    const palette = record.element.classList.contains('figma-swatch');
    const followsWriting = record.element.id === 'signature-names';
    const waitForWriting = followsWriting && !prerequisite.immediate;
    const animateDirect = fast && !record.keepOrder && !palette && !waitForWriting;
    if (animateDirect) record.element.classList.add('reveal-direct');
    const skipGap = animateDirect || (record.keepOrder && prerequisite.immediate);
    const remaining = skipGap ? 0 : Math.max(0, prerequisite.started + record.gap - time);
    showLayer(record, time, false, remaining + record.stagger);
  }
  for (const {record} of enter) scheduleDependent(record);

  const weekRecord = revealByElement.get(week);
  if (weekRecord.started === null) {
    routeGraphic.classList.remove('route-visible');
  } else if (!routeGraphic.classList.contains('route-visible')) {
    const heartLag = weekRecord.immediate ? 0 : 120;
    routeGraphic.style.transitionDelay = Math.max(0, weekRecord.started + heartLag - time) + 'ms';
    routeGraphic.classList.add('route-visible');
  }
}

let activeDrawing;
let accentTimer;

function updateDrawingAccents(time, height) {
  clearTimeout(accentTimer);
  if (activeDrawing) {
    const rect = activeDrawing.getBoundingClientRect();
    if (rect.bottom > 0 && rect.top < height) return;
    activeDrawing = null;
  }
  for (const record of drawings) {
    const drawing = record.element;
    if (record.started === null || drawing.classList.contains('accent-playing')) continue;
    const rect = drawing.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > height * .86) continue;

    const wait = record.started + 535 - time;
    if (wait > 0) {
      accentTimer = setTimeout(requestScrollFrame, Math.max(16, wait));
      return;
    }
    activeDrawing = drawing;
    drawing.classList.add('accent-playing');
    const gestures = drawing.getAnimations({ subtree: true }).filter(animation =>
      Number.isFinite(animation.effect?.getComputedTiming().endTime));
    Promise.allSettled(gestures.map(gesture => gesture.finished)).then(() => {
      if (activeDrawing === drawing) activeDrawing = null;
      requestScrollFrame();
    });
    return;
  }
}

let previousScroll = scrollY;
let scrollFrame = null;

function drawScrollFrame(time) {
  scrollFrame = null;
  if (invitation.hidden) return;
  const height = innerHeight;
  const distance = Math.abs(scrollY - previousScroll);
  const fast = distance > Math.max(220, height * .43);
  previousScroll = scrollY;
  if (!reduceMotion.matches) {
    updateReveals(time, height, fast);
    updateDrawingAccents(time, height);
  }
  updateHeart(height, fast, time);
}

function requestScrollFrame() {
  if (scrollFrame === null) scrollFrame = requestAnimationFrame(drawScrollFrame);
}

function applyMotionPreference() {
  invitation.classList.toggle('motion-ready', !reduceMotion.matches);
  if (reduceMotion.matches) cover.classList.remove('cover-animate');
  requestScrollFrame();
  scheduleArrow();
}

invitation.addEventListener('focusin', event => {
  for (const record of reveals) {
    if (record.element.contains(event.target) && record.started === null) showLayer(record, performance.now(), true);
  }
});

addEventListener('scroll', () => {
  requestScrollFrame();
  scheduleArrow();
}, { passive: true });
addEventListener('resize', requestScrollFrame, { passive: true });
if ('IntersectionObserver' in window) {
  const watchSparks = new IntersectionObserver(entries => {
    for (const entry of entries) entry.target.classList.toggle('spark-in-view', entry.intersectionRatio >= .55);
  }, { threshold: .55 });
  invitation.querySelectorAll('.figma-spark, .ring-art, .glasses-art').forEach(element => watchSparks.observe(element));
}
reduceMotion.addEventListener('change', applyMotionPreference);
applyMotionPreference();

scrollHint.addEventListener('click', event => {
  event.preventDefault();
  document.querySelector('#date').scrollIntoView({ behavior: reduceMotion.matches ? 'instant' : 'smooth' });
});

const rsvp = document.querySelector('#rsvp');
const guestNames = document.querySelector('#guest-names');
const result = rsvp.querySelector('.form-result');
const transferChoice = document.querySelector('#transfer-choice');
const dietChoice = document.querySelector('#diet-choice');

rsvp.addEventListener('change', event => {
  if (event.target.name !== 'attendance') return;
  const attending = event.target.value === 'yes';
  transferChoice.disabled = !attending;
  transferChoice.hidden = !attending;
  dietChoice.hidden = !attending;
  dietChoice.querySelector('input').disabled = !attending;
});
const sendButton = rsvp.querySelector('button[type="submit"]');
let pending = false;
let lastRequest = null;

function showFormResult(message, state) {
  result.dataset.state = state;
  result.textContent = message;
}

rsvp.addEventListener('input', () => {
  guestNames.setCustomValidity('');
  if (!pending) result.textContent = '';
});

rsvp.addEventListener('submit', async event => {
  event.preventDefault();
  if (pending) return;

  const names = guestNames.value.trim();
  if (!names) {
    guestNames.setCustomValidity('Введите имена приглашенных.');
    guestNames.reportValidity();
    return;
  }

  const endpoint = window.weddingRsvpEndpoint?.trim();
  if (!endpoint) {
    showFormResult('Прием ответов еще не подключен.', 'error');
    return;
  }

  const body = new URLSearchParams(new FormData(rsvp));
  body.set('names', names);
  const payload = body.toString();
  if (lastRequest?.payload !== payload) {
    lastRequest = { payload, id: crypto.randomUUID() };
  }
  body.set('request_id', lastRequest.id);

  pending = true;
  sendButton.disabled = true;
  rsvp.setAttribute('aria-busy', 'true');
  showFormResult('Отправляем ответ…', 'pending');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(endpoint, { method: 'POST', body, signal: controller.signal });
    const data = await response.json();
    if (!response.ok || data.ok !== true) throw new Error('Ответ не подтвержден');
    rsvp.reset();
    transferChoice.disabled = false;
    transferChoice.hidden = false;
    dietChoice.hidden = false;
    dietChoice.querySelector('input').disabled = false;
    lastRequest = null;
    showFormResult('Спасибо, ваш ответ получен!', 'success');
  } catch {
    showFormResult('Не удалось подтвердить отправку. Попробуйте еще раз.', 'error');
  } finally {
    clearTimeout(timeout);
    pending = false;
    sendButton.disabled = false;
    rsvp.removeAttribute('aria-busy');
  }
});
