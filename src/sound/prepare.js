import { renderLoop } from './track.js';

// Prepare both stems off the UI thread, before the first tap if possible.
for (const channel of ['fire', 'rain']) {
  const pair = renderLoop(channel);
  self.postMessage(
    { channel, pair },
    pair.map((data) => data.buffer),
  );
}
self.close();
