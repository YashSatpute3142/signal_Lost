// Menu sounds for every button and link, set up once for the whole page.
import { play, unlock, warmUp } from './engine.js';

const target = (event) => event.target.closest?.('button, a, [role=button]');

export function bindUiSounds() {
  let lastHover = null;
  // Browsers only start sound after a click or key press.
  const first = () => {
    unlock();
    warmUp(['uiHover', 'uiClick', 'uiBack', 'uiReady', 'step1', 'step2', 'doorOpen', 'ambience']);
  };
  addEventListener('pointerdown', first);
  addEventListener('keydown', first);
  document.addEventListener('pointerover', (event) => {
    const el = target(event);
    if (el && el !== lastHover && !el.disabled) play('uiHover', { gain: 0.5 });
    lastHover = el;
  });
  document.addEventListener('click', (event) => {
    const el = target(event);
    if (!el || el.disabled) return;
    play(el.dataset.sound === 'back' ? 'uiBack' : el.dataset.sound === 'ready' ? 'uiReady' : 'uiClick', { gain: 0.7 });
  });
}
