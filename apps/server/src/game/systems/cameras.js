// What one camera shows. Uses the same sight rules as the Explorer, from the camera's tile.
import { getExplorerView } from '@signal-lost/game-core';
import { ErrorCode } from '@signal-lost/shared';
import { RoomError } from '../../modules/rooms/rooms.js';

export function cameraFeed(map, state, cameraId) {
  const camera = map.cameras.find((c) => c.id === cameraId);
  if (!camera) throw new RoomError(ErrorCode.INVALID_PAYLOAD, 'There is no such camera.');
  // No power, no picture: an empty feed says nothing about what is in front of the camera.
  if (!state.facility.power) return { cameraId, tiles: [], entities: [] };
  const { visibleTiles, visibleObjects } = getExplorerView({
    map, doorStates: state.doorStates, position: camera, radius: camera.radius, collectedIds: state.explorer.collectedIds,
  });
  const { x, y } = state.explorer.position;
  const explorerSeen = visibleTiles.some((t) => t.x === Math.floor(x) && t.y === Math.floor(y));
  const entities = explorerSeen ? [...visibleObjects, { id: 'explorer', type: 'EXPLORER', x, y }] : visibleObjects;
  return { cameraId, tiles: visibleTiles, entities };
}
