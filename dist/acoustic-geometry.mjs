export const ABSORBER_TUBE = Object.freeze({tubeLength: 100, tubeHeight: 20});

export function slitCellDimensions({pathMM, gap, breadth, wall, folded}) {
  const openingLeg = wall + gap / 2;
  const turn = folded ? breadth + wall : 0;
  const run = (pathMM - openingLeg - turn) / (folded ? 2 : 1);
  return {
    run,
    cellLength: run + gap + 2 * wall + (folded ? breadth / 2 : 0),
    cellWidth: folded ? 2 * breadth + 3 * wall : breadth + 2 * wall,
  };
}

export function slitCellLayout({run, gap, breadth}, wall, folded) {
  const entryY = wall + breadth / 2;
  const entryX = wall + gap / 2;
  const returnX = entryX + run;
  const channels = [[wall, wall, returnX - wall, breadth]];
  const route = [[entryX, entryY, 2 * wall + gap], [entryX, entryY, wall + gap / 2],
    [returnX, entryY, wall + gap / 2]];
  if (folded) {
    channels.push([returnX, wall, breadth / 2, 2 * breadth + wall],
      [entryX, 2 * wall + breadth, run, breadth]);
    route.push([returnX, entryY + breadth + wall, wall + gap / 2], [entryX, entryY + breadth + wall, wall + gap / 2]);
  }
  return {entry: [wall, wall, gap, breadth], channels, route};
}
