import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium, webkit } from 'playwright';

const entry = new URL('../index.html', import.meta.url).href;
const ready = () => {
  const canvas = document.querySelector('#lake');
  return (
    canvas?.dataset.renderer &&
    canvas.width !== 300 &&
    Math.abs(canvas.width / canvas.height - innerWidth / innerHeight) < 0.01
  );
};
const isChromeInstalled = existsSync('/Applications/Google Chrome.app');
const options = {
  chromium:
    !existsSync(chromium.executablePath()) && isChromeInstalled ? { channel: 'chrome' } : {},
  webkit: process.env.WEBKIT_PATH ? { executablePath: process.env.WEBKIT_PATH } : {},
};

async function localPage(browser, settings = {}, fallbacks = false) {
  const errors = [];
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    ...settings,
  });
  page.setDefaultTimeout(7000);
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) errors.push('External resource: ' + request.url());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 200));
  });
  await page.addInitScript((fallbacks) => {
    if (fallbacks) {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : get.call(this, type, ...args);
      };
      Object.defineProperty(AudioContext.prototype, 'audioWorklet', {
        get() {
          return undefined;
        },
      });
    }
    // Measure actual audio at the end of the graph, including mute and fades.
    const qa = (window.qa = { mode: 'unstarted', pops: 0, nowDelta: 0 });
    const now = Date.now;
    Date.now = () => now() + qa.nowDelta;
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (...args) {
      const result = connect.apply(this, args);
      if (this instanceof AudioBufferSourceNode) qa.mode = 'buffer';
      if (window.AudioWorkletNode && this instanceof AudioWorkletNode) qa.mode = 'stream';
      if (args[0] === this.context.destination) {
        qa.meter = this.context.createAnalyser();
        connect.call(this, qa.meter);
      }
      return result;
    };
    const post = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (data, ...rest) {
      if (data?.power === 1) qa.pops++;
      return post.call(this, data, ...rest);
    };
    qa.samples = new Float32Array(2048);
    qa.rms = () => {
      qa.meter?.getFloatTimeDomainData(qa.samples);
      return Math.sqrt(qa.samples.reduce((sum, x) => sum + x * x, 0) / qa.samples.length);
    };
  }, fallbacks);
  await page.goto(entry);
  await page.waitForFunction(ready);
  return {
    page,
    finish: async () => {
      await page.close();
      assert.deepEqual(errors, []);
    },
  };
}

async function audioOn(page) {
  await page.waitForFunction(() => qa.meter?.context.state === 'running' && qa.rms() > 0.002);
}

async function audioOff(page) {
  await page.waitForFunction(() => qa.meter?.context.state === 'suspended');
  assert.ok(await page.evaluate(() => qa.rms() < 0.001));
}

async function clip(page) {
  const { width: w, height: h } = page.viewportSize();
  return page.screenshot({
    clip: {
      x: Math.round(w * 0.28),
      y: Math.round(h * 0.29),
      width: Math.round(w * 0.44),
      height: Math.round(h * 0.39),
    },
  });
}

async function checkLayout(page) {
  const issues = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('button,input,.mixer,h1,#schedule')];
    const problems = [];
    for (const el of nodes) {
      const b = el.getBoundingClientRect();
      if (!b.width) continue;
      if (b.left < -0.5 || b.right > innerWidth + 0.5 || b.top < 0 || b.bottom > innerHeight + 0.5)
        problems.push([el.id || el.tagName, b.toJSON()]);
      if (el.scrollWidth > el.clientWidth + 2 && el.classList.contains('channel-toggle'))
        problems.push('channel label overflow');
      if (el.matches('button,input')) {
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        if (!el.contains(hit)) problems.push([el.id || el.textContent, 'covered by', hit?.id]);
      }
    }
    if (
      document.querySelector('h1').getBoundingClientRect().right >
      document.querySelector('.tools').getBoundingClientRect().left
    )
      problems.push('header collision');
    return problems;
  });
  assert.deepEqual(issues, [], JSON.stringify({ viewport: page.viewportSize(), issues }));
}

for (const engine of [chromium, webkit]) {
  test(engine.name() + ' · offline Emberlake', { timeout: 150000 }, async (t) => {
    const browser = await engine.launch(options[engine.name()]);
    t.after(() => browser.close());

    await t.test('the fire moves, pauses and resumes without external resources', async () => {
      const { page, finish } = await localPage(browser);
      assert.match(
        await page.locator('#lake').getAttribute('data-renderer'),
        /^(webgl2|canvas2d)$/,
      );
      assert.equal(await page.evaluate(() => qa.mode), 'unstarted');
      const a = await clip(page);
      await page.waitForTimeout(280);
      const b = await clip(page);
      assert.ok(!a.equals(b));
      await page.locator('#motion').click();
      await page.waitForTimeout(80);
      const frozen = await clip(page);
      await page.waitForTimeout(320);
      assert.ok(frozen.equals(await clip(page)), 'moving region should be stationary on pause');
      await page.keyboard.press('p');
      await page.waitForTimeout(230);
      assert.ok(!frozen.equals(await clip(page)));
      await page.keyboard.press('h');
      await page.waitForSelector('body.quiet');
      await page.mouse.move(231, 168);
      await page.waitForSelector('body:not(.quiet)');
      await checkLayout(page);
      await finish();
    });

    await t.test(
      'two live stereo channels, spark gestures, mute, restoration and rapid changes',
      async () => {
        const { page, finish } = await localPage(browser);
        const sound = page.locator('#sound');
        const fire = page.locator('#fire');
        const rain = page.locator('#rain');
        assert.equal(await rain.inputValue(), '0');
        await sound.click();
        await audioOn(page);
        assert.equal(await page.evaluate(() => qa.mode), 'stream');
        await page.mouse.click(630, 513);
        await page.waitForFunction(() => qa.pops === 1);
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => qa.pops === 2);
        await page.locator('#rain-toggle').click();
        assert.equal(await rain.inputValue(), '45');
        await fire.press('Home');
        assert.equal(await fire.inputValue(), '0');
        await page.waitForTimeout(480);
        await audioOn(page);
        await rain.press('End');
        assert.equal(await rain.inputValue(), '100');
        await page.keyboard.press('r');
        await audioOff(page);
        await page.keyboard.press('r');
        await audioOn(page);
        assert.equal(await rain.inputValue(), '100');
        await page.locator('#fire-toggle').click();
        assert.equal(await fire.inputValue(), '70');
        for (let i = 0; i < 5; i++) await page.keyboard.press('m');
        await audioOff(page);
        await sound.click();
        await audioOn(page);
        await page.waitForSelector('body.quiet', { timeout: 8500 });
        await page.mouse.move(288, 178);
        await page.waitForSelector('body:not(.quiet)');
        await finish();
      },
    );

    await t.test('timer cancellation, expiry and restart', async () => {
      const { page, finish } = await localPage(browser);
      await page.locator('#sound').click();
      await audioOn(page);
      await page.keyboard.press('t');
      await page.locator('[data-minutes="30"]').click();
      assert.match(await page.locator('#countdown').innerText(), /^(30:00|29:5\d)$/);
      await page.locator('#timer').click();
      await page.locator('#cancel').click();
      assert.equal(await page.locator('#countdown').textContent(), '');
      await page.locator('#timer').click();
      await page.locator('[data-minutes="15"]').click();
      await page.evaluate(() => (qa.nowDelta += 905000));
      await audioOff(page);
      assert.equal(await page.locator('#motion').getAttribute('aria-label'), '움직임 재생');
      assert.equal(await page.locator('#countdown').textContent(), '');
      await page.locator('#sound').click();
      await audioOn(page);
      await page.locator('#motion').click();
      await page.locator('#timer').click();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#schedule').isVisible(), false);
      await finish();
    });

    await t.test('touch input, rotation, short windows and the longest timer', async () => {
      const { page, finish } = await localPage(browser, {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      await page.locator('#rain-toggle').tap();
      await audioOn(page);
      await page.locator('#timer').tap();
      await page.locator('[data-minutes="120"]').tap();
      for (const [width, height] of [
        [390, 844],
        [320, 568],
        [375, 667],
        [568, 320],
        [667, 375],
        [844, 390],
        [912, 996],
        [1024, 768],
        [1800, 680],
        [2560, 720],
      ]) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(ready);
        await checkLayout(page);
        await page.locator('#timer').tap();
        await checkLayout(page);
        await page.touchscreen.tap(8, Math.floor(height / 2));
        assert.equal(await page.locator('#schedule').isVisible(), false);
      }
      await finish();
    });

    await t.test('motion preference and non-WebGL, non-worklet fallbacks', async () => {
      const { page, finish } = await localPage(browser, { reducedMotion: 'reduce' }, true);
      assert.equal(await page.locator('#lake').getAttribute('data-renderer'), 'canvas2d');
      assert.equal(await page.locator('#motion').getAttribute('aria-label'), '움직임 재생');
      const frozen = await clip(page);
      await page.waitForTimeout(250);
      assert.ok(frozen.equals(await clip(page)));
      await page.keyboard.press('p');
      await page.waitForTimeout(300);
      assert.ok(!frozen.equals(await clip(page)));
      await page.locator('#sound').click();
      await audioOn(page);
      assert.equal(await page.evaluate(() => qa.mode), 'buffer');
      await page.locator('#rain-toggle').click();
      await page.locator('#fire-toggle').click();
      await audioOn(page);
      await finish();
    });

    if (engine === chromium)
      await t.test('native fullscreen and recovery from WebGL context loss', async () => {
        const { page, finish } = await localPage(browser);
        await page.locator('#fullscreen').click();
        await page.waitForFunction(() => !!document.fullscreenElement);
        await page.keyboard.press('f');
        await page.waitForFunction(() => !document.fullscreenElement);
        if ((await page.locator('#lake').getAttribute('data-renderer')) === 'webgl2') {
          await page.evaluate(() =>
            document
              .getElementById('lake')
              .getContext('webgl2')
              .getExtension('WEBGL_lose_context')
              .loseContext(),
          );
        }
        await page.waitForSelector('[data-renderer=canvas2d]');
        const before = await clip(page);
        await page.waitForTimeout(300);
        assert.ok(!before.equals(await clip(page)));
        await finish();
      });
  });
}
