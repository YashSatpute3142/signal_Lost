// SERVER ONLY. The web app must never import this folder.
import { loadMap } from '@signal-lost/game-core';
import forgottenLaboratory from './forgotten-laboratory.v1.json' with { type: 'json' };

export const FACILITIES = Object.freeze({
  [forgottenLaboratory.id]: loadMap(forgottenLaboratory),
});
