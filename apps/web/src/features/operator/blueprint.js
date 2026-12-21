// The Operator's blueprint map. Layout, rooms, doors, cameras and the Explorer. No items, no hazards.
export const CELL = 24;

export function drawBlueprint(c, map, { doors, explorer, camera, requests, blink, dark = false }) {
  const w = map.tiles[0].length * CELL;
  const h = map.tiles.length * CELL;
  const rect = (color, x, y, width, height) => { c.fillStyle = color; c.fillRect(x, y, width, height); };
  rect('#0d2238', 0, 0, w, h);
  const wall = (x, y) => (map.tiles[y]?.[x] ?? '#') === '#';
  map.tiles.forEach((row, y) => [...row].forEach((char, x) => {
    const px = x * CELL;
    const py = y * CELL;
    if (char === '#') return;
    rect('#163656', px, py, CELL, CELL);
    rect('#2c5780', px, py, 1, 1);
    // Walls are drawn as lines along the floor they border, like a drawing.
    if (wall(x, y - 1)) rect('#8fb6d6', px, py, CELL, 2);
    if (wall(x, y + 1)) rect('#8fb6d6', px, py + CELL - 2, CELL, 2);
    if (wall(x - 1, y)) rect('#8fb6d6', px, py, 2, CELL);
    if (wall(x + 1, y)) rect('#8fb6d6', px + CELL - 2, py, 2, CELL);
    if (char === 'o') { c.strokeStyle = '#2c5780'; c.lineWidth = 2; c.strokeRect(px + 5, py + 5, CELL - 10, CELL - 10); }
  }));

  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '13px "IBM Plex Mono", monospace';
  c.fillStyle = '#d5e0d2';
  for (const r of map.rooms) c.fillText(r.name.toUpperCase(), (r.x + r.w / 2) * CELL, (r.y + (r.h > 3 ? r.h / 2 : 1.5)) * CELL, r.w * CELL - 6);

  for (const d of doors) {
    const x = d.x * CELL;
    const y = d.y * CELL;
    // Shape and letter carry the state too, not only the colour.
    const color = d.state === 'LOCKED' ? '#c4483b' : d.state === 'CLOSED' ? '#e8ac45' : '#8fc58a';
    rect('#163656', x, y, CELL, CELL);
    if (d.state === 'OPEN') { rect(color, x + 1, y + 1, 4, CELL - 2); rect(color, x + CELL - 5, y + 1, 4, CELL - 2); }
    else {
      rect(color, x + 3, y + 3, CELL - 6, CELL - 6);
      if (d.electronic) { c.fillStyle = '#070908'; c.font = 'bold 14px "IBM Plex Mono", monospace'; c.fillText(d.state === 'LOCKED' ? 'L' : 'E', x + CELL / 2, y + CELL / 2 + 1); }
    }
    if (requests.includes(d.id) && blink) { c.strokeStyle = '#f6d58a'; c.lineWidth = 3; c.strokeRect(x - 5, y - 5, CELL + 10, CELL + 10); }
  }

  c.font = 'bold 11px "IBM Plex Mono", monospace';
  for (const cam of map.cameras) {
    const active = cam.id === camera;
    // No power: the camera turns red and shows an X instead of its number.
    rect(dark ? '#c4483b' : active ? '#f6d58a' : '#8fb6d6', cam.x * CELL + 2, cam.y * CELL + 4, 20, 15);
    c.fillStyle = dark ? '#070908' : '#0d2238';
    c.fillText(dark ? 'X' : cam.id.slice(-1), (cam.x + 0.5) * CELL, cam.y * CELL + 12);
  }

  if (!explorer) return;
  const x = explorer.x * CELL;
  const y = explorer.y * CELL;
  c.beginPath();
  c.moveTo(x, y - 10); c.lineTo(x + 10, y); c.lineTo(x, y + 10); c.lineTo(x - 10, y); c.closePath();
  c.fillStyle = '#f2f6ee';
  c.fill();
  c.strokeStyle = '#070908';
  c.lineWidth = 2;
  c.stroke();
}
