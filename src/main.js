import { createWorld } from './world.js';
import { Mixer } from './sound/mixer.js';
import { MobileMixer, useMobileAudio } from './sound/mobile.js';

const byId = (id) => document.getElementById(id);
const sound = byId('sound');
const motion = byId('motion');
const fullscreen = byId('fullscreen');
const timer = byId('timer');
const schedule = byId('schedule');
const countdown = byId('countdown');
const message = byId('message');
const levels = { fire: 70, rain: 0 };
const remembered = { fire: 70, rain: 45 };
let playing = false;
let idle, notice, interval;
let deadline = 0;

function soundError() {
  playing = false;
  syncSound();
  announce('소리를 재생할 수 없어요. 브라우저의 오디오 설정을 확인해 주세요.');
}
const mixer = useMobileAudio()
  ? new MobileMixer(byId('ambience'), {
      control: setPlayback,
      expire: finishTimer,
      error: soundError,
    })
  : new Mixer(soundError);
const world = createWorld((power, pan, stoked) => mixer.pop(power, pan, stoked));

function announce(text) {
  clearTimeout(notice);
  message.textContent = text;
  notice = setTimeout(() => (message.textContent = ''), 3200);
}

function button(element, label, icon) {
  element.setAttribute('aria-label', label);
  element.querySelector('use').setAttribute('href', '#i-' + icon);
}

function hide() {
  clearTimeout(idle);
  if (schedule.hidden) document.body.classList.add('quiet');
}

function reveal() {
  clearTimeout(idle);
  document.body.classList.remove('quiet');
  if ((playing || isFullscreen()) && schedule.hidden && !world.paused) {
    idle = setTimeout(() => {
      if (!document.querySelector(':focus-visible') && !document.querySelector('input:active'))
        hide();
    }, 5500);
  }
}

function syncSound(editing = false) {
  if (!levels.fire && !levels.rain) playing = false;
  for (const channel of ['fire', 'rain']) {
    const level = levels[channel];
    const range = byId(channel);
    const label = byId(channel + '-toggle');
    label.setAttribute('aria-pressed', String(playing && level > 0));
    label.classList.toggle('selected', level > 0);
    label.querySelector('.percent').textContent = level + '%';
    range.value = level;
    range.style.setProperty('--fill', level + '%');
    range.setAttribute('aria-valuenow', level);
    range.setAttribute('aria-valuetext', level + '%');
  }
  button(sound, playing ? '소리 끄기' : '소리 켜기', playing ? 'on' : 'off');
  mixer.set(playing, levels.fire / 100, levels.rain / 100, editing);
  world.rain(levels.rain / 100);
  reveal();
}

function setPlayback(next) {
  if (next && !levels.fire && !levels.rain) levels.fire = remembered.fire;
  playing = next;
  syncSound();
}

function toggleSound() {
  setPlayback(!playing);
}

function toggleChannel(channel) {
  const enabled = levels[channel] > 0;
  if (!playing && enabled) playing = true;
  else {
    levels[channel] = enabled ? 0 : remembered[channel];
    playing = true;
  }
  syncSound();
}

for (const channel of ['fire', 'rain']) {
  const input = byId(channel);
  byId(channel + '-toggle').addEventListener('click', () => toggleChannel(channel));
  input.addEventListener('input', () => {
    levels[channel] = input.valueAsNumber;
    playing = true;
    syncSound(true);
  });
  input.addEventListener('change', () => {
    if (levels[channel]) remembered[channel] = levels[channel];
    mixer.flush?.();
  });
}
sound.addEventListener('click', toggleSound);

function pause(value) {
  world.pause(value);
  button(motion, value ? '움직임 재생' : '움직임 멈추기', value ? 'play' : 'pause');
  reveal();
}

motion.addEventListener('click', () => pause(!world.paused));

function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}
const canExpand = document.fullscreenEnabled || document.webkitFullscreenEnabled;

function syncFullscreen() {
  if (!canExpand) button(fullscreen, '조작부 숨기기', 'hide');
  else if (isFullscreen()) button(fullscreen, '전체 화면 종료', 'exit');
  else button(fullscreen, '전체 화면', 'full');
  reveal();
}

async function expand() {
  if (!canExpand) {
    hide();
    return;
  }
  try {
    if (isFullscreen())
      await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
    else {
      const root = document.documentElement;
      await (root.requestFullscreen ?? root.webkitRequestFullscreen).call(root);
    }
  } catch {
    announce('이 창에서는 전체 화면으로 전환할 수 없어요.');
  }
}

fullscreen.addEventListener('click', expand);
document.addEventListener('fullscreenchange', syncFullscreen);
document.addEventListener('webkitfullscreenchange', syncFullscreen);

function openTimer(open, returnFocus = true) {
  schedule.hidden = !open;
  timer.setAttribute('aria-expanded', String(open));
  if (open) {
    const selected =
      schedule.querySelector('[aria-pressed=true]') ?? schedule.querySelector('button');
    selected.focus({ preventScroll: true });
  } else if (returnFocus) timer.focus({ preventScroll: true });
  reveal();
}

function finishTimer() {
  if (!deadline) return;
  setPlayback(false);
  mixer.release?.();
  pause(true);
  setTimer(0);
  announce('취침 타이머가 끝났어요.');
}

function clock() {
  const left = Math.ceil((deadline - Date.now()) / 1000);
  if (left <= 0) return finishTimer();
  const hours = Math.floor(left / 3600);
  const minutes = Math.floor(left / 60) % 60;
  const mm = String(minutes).padStart(2, '0');
  countdown.textContent =
    (hours ? hours + ':' : '') + mm + ':' + String(left % 60).padStart(2, '0');
}

function setTimer(minutes) {
  clearInterval(interval);
  deadline = minutes ? Date.now() + minutes * 60000 : 0;
  mixer.endAt(deadline);
  const time = new Date(deadline).toLocaleTimeString('ko-KR', {
    hour: 'numeric',
    minute: '2-digit',
  });
  byId('timer-note').textContent = deadline
    ? time + '에 소리와 움직임이 멈춰요.'
    : '시간이 되면 소리와 움직임이 멈춰요.';
  timer.classList.toggle('selected', !!deadline);
  byId('cancel').hidden = !deadline;
  for (const choice of schedule.querySelectorAll('.choices button')) {
    choice.setAttribute('aria-pressed', String(Number(choice.dataset.minutes) === minutes));
  }
  if (deadline) {
    clock();
    interval = setInterval(clock, 500);
  } else countdown.textContent = '';
}

timer.addEventListener('click', () => openTimer(schedule.hidden));
schedule.addEventListener('click', (event) => {
  const target = event.target.closest('[data-minutes]');
  if (!target) return;
  setTimer(Number(target.dataset.minutes));
  openTimer(false);
});
document.addEventListener('visibilitychange', () => {
  if (deadline) clock();
});
window.addEventListener('pageshow', () => {
  if (deadline) clock();
});
document.addEventListener('click', (event) => {
  if (!schedule.hidden && !schedule.contains(event.target) && !timer.contains(event.target)) {
    openTimer(false, false);
  }
});

byId('scene').addEventListener('click', (event) => {
  if (!schedule.hidden) return;
  if (document.body.classList.contains('quiet')) reveal();
  else if (!world.stoke(event.clientX, event.clientY)) hide();
  else reveal();
});
document.addEventListener(
  'pointermove',
  (event) => {
    if (event.pointerType === 'mouse') reveal();
  },
  { passive: true },
);
document.addEventListener('focusin', reveal);
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  const quiet = document.body.classList.contains('quiet');
  reveal();
  if (event.repeat) return;
  switch (event.code) {
    case 'Enter':
      if (!event.target.closest('button,input')) world.stoke();
      break;
    case 'KeyH':
      if (!quiet) hide();
      break;
    case 'KeyP':
      pause(!world.paused);
      break;
    case 'KeyF':
      expand();
      break;
    case 'KeyT':
      openTimer(schedule.hidden);
      break;
    case 'KeyR':
      toggleChannel('rain');
      break;
    case 'Space':
      if (event.target.closest('button,input')) return;
      event.preventDefault();
      toggleSound();
      break;
    case 'KeyM':
      toggleSound();
      break;
    case 'Escape':
      if (!schedule.hidden) openTimer(false);
      break;
  }
});

syncSound();
syncFullscreen();
pause(world.paused);
