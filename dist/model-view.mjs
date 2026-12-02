import {ABSORBER_TUBE, slitCellLayout} from './acoustic-geometry.mjs';

const rgb = {
  plate: '#4696b4', cavity: '#57d9cd', fiber: '#cfab70', channel: '#69e0cd', neck: '#efaa72', shell: '#9cb2cf',
};
const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
const faces = [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
const fmt = value => Number(value.toFixed(2)).toString();

function corners(x, y, z, length, width, height) {
  return [[x,y,z],[x+length,y,z],[x+length,y+width,z],[x,y+width,z],
    [x,y,z+height],[x+length,y,z+height],[x+length,y+width,z+height],[x,y+width,z+height]];
}

function box(scene, x, y, z, length, width, height, color, opacity = .35) {
  const points = corners(x, y, z, length, width, height);
  const material = rgb[color];
  const sides = faces.map((face, index) => ({
    points: face.map(vertex => points[vertex]), color: material, stroke: material, opacity: opacity * (index === 1 ? 1 : .67),
  }));
  scene.surfaces.push(...sides);
  return {top: sides[1], bottom: sides[0]};
}

function outline(scene, x, y, z, length, width, height) {
  const points = corners(x, y, z, length, width, height);
  for (const [from, to] of edges) scene.lines.push([points[from], points[to]]);
}

function perforations(length, width, z, hole, pitch, detail, base) {
  const columns = Math.floor(length / pitch);
  const rows = Math.floor(width / pitch);
  const step = detail ? 1 : Math.max(1, Math.ceil(Math.sqrt(columns * rows / 720)));
  const outlines = [];
  for (let column = 0; column < columns; column += step) {
    const x = base + (length - columns * pitch) / 2 + (column + .5) * pitch;
    for (let row = 0; row < rows; row += step) {
      const y = (width - rows * pitch) / 2 + (row + .5) * pitch;
      const points = Array.from({length: 10}, (_, index) => {
        const angle = index * Math.PI / 5;
        return [x + hole / 2 * Math.cos(angle), y + hole / 2 * Math.sin(angle), z];
      });
      outlines.push(points);
    }
  }
  return outlines;
}

function panel(scene, input, g, detail, z = 0, liner = false) {
  const pitch = g.hole * Math.sqrt(Math.PI / (4 * g.ratio));
  const length = liner ? input.length - input.allowance : input.length;
  const width = input.width;
  const base = liner ? input.allowance / 2 : 0;
  const viewLength = detail ? Math.min(length, pitch * 6) : length;
  const viewWidth = detail ? Math.min(width, pitch * 6) : width;
  const plateZ = liner ? z : z + g.depth;
  const cavityZ = liner ? z + g.plate : z;
  box(scene, base, 0, cavityZ, viewLength, viewWidth, g.depth, 'cavity', .24);
  const plate = box(scene, base, 0, plateZ, viewLength, viewWidth, g.plate, 'plate', .94);
  plate.top.holes = perforations(viewLength, viewWidth, plateZ + g.plate, g.hole, pitch, detail, base);
  plate.bottom.holes = plate.top.holes.map(polygon => polygon.map(([x, y]) => [x, y, plateZ]));
  scene.bounds = {x: base, y: 0, z, length: viewLength, width: viewWidth, height: g.plate + g.depth};
  scene.facts = [['板厚', fmt(g.plate) + ' mm'], ['净背腔', fmt(g.depth) + ' mm'],
    ['孔径', fmt(g.hole) + ' mm'], ['开孔率', fmt(g.ratio * 100) + '%'], ['等效孔距', fmt(pitch) + ' mm']];
  scene.note = detail ? '板面按实径开孔，方形排列按开孔率换算。青色区域为背腔空气域。'
    : '板面使用等效方形排孔，青色区域为背腔空气域。整体视图抽样显示小孔。';
  scene.detail = '局部孔阵';
}

function renderSlitCell(scene, layout, g, wall, x, y, closed) {
  const {channels, entry} = layout;
  const whole = [0, 0, g.cellLength, g.cellWidth];
  function solid(rectangles, z, height, opacity) {
    const divisions = axis => [...new Set([0, whole[axis + 2], ...rectangles.flatMap(rect => [rect[axis], rect[axis] + rect[axis + 2]])])].sort((a, b) => a - b);
    const xs = divisions(0), ys = divisions(1);
    for (let i = 1; i < xs.length; i++) for (let j = 1; j < ys.length; j++) {
      const left = xs[i - 1], right = xs[i], front = ys[j - 1], back = ys[j];
      if (rectangles.some(([ox, oy, dx, dy]) => left >= ox && right <= ox + dx && front >= oy && back <= oy + dy)) continue;
      box(scene, x + left, y + front, z, right - left, back - front, height, 'shell', opacity);
    }
  }
  box(scene, x, y, 0, g.cellLength, g.cellWidth, wall, 'shell', .38);
  solid(channels, wall, g.gap, .46);
  if (closed) solid([entry], wall + g.gap, wall, .82);
  else {
    const [ex, ey, dx, dy] = entry;
    box(scene, x + ex, y + ey, wall + g.gap, dx, dy, wall, 'neck', .55);
  }
}

function slit(scene, input, g, folded, detail, closed) {
  const length = Math.max(input.length, input.width);
  const width = Math.min(input.length, input.width);
  const wall = input.wall;
  const columns = Math.floor(length / g.cellLength);
  const rows = Math.floor(width / g.cellWidth);
  const bounds = {x: 0, y: 0, z: 0, length: detail ? g.cellLength : length, width: detail ? g.cellWidth : width, height: g.gap + 2 * wall};
  scene.bounds = bounds;
  const layout = slitCellLayout(g, wall, folded);
  scene.route = layout.route;
  const stride = detail ? 1 : Math.max(1, Math.ceil(Math.sqrt(g.cells / 65)));
  for (let i = 0; i < (detail ? 1 : columns); i += stride) {
    for (let j = 0; j < (detail ? 1 : rows); j += stride) {
      const x = i * g.cellLength;
      const y = j * g.cellWidth;
      if (detail) renderSlitCell(scene, layout, g, wall, x, y, closed);
      if (!detail || !closed) {
        for (const [cx, cy, dx, dy] of layout.channels) box(scene, x + cx, y + cy, wall, dx, dy, g.gap, 'channel', .28);
        if (!detail) {
          const [ex, ey, dx, dy] = layout.entry;
          box(scene, x + ex, y + ey, wall + g.gap, dx, dy, wall, 'neck', .55);
        }
      }
    }
  }
  scene.facts = [['声程', fmt(g.pathMM) + ' mm'], ['通道净宽 × 净高', fmt(g.breadth) + ' × ' + fmt(g.gap) + ' mm'],
    ['单元平面', fmt(g.cellLength) + ' × ' + fmt(g.cellWidth) + ' mm'], ['阵列', columns + ' × ' + rows]];
  scene.note = closed && detail ? '灰色为实体壁面，盖板仅在入口留孔。'
    : '青色为通道空气域，橙色为入口。' + (detail ? '灰色为底板与隔墙。' : '切换单元剖视可查看底板和隔墙。');
  scene.note += (folded ? ' 拐弯采用矩形回转腔。' : '')
    + (!detail && stride > 1 ? '阵列按间隔抽样显示。' : '');
  scene.detail = '单元剖视';
}

function solverSection(plan, scene) {
  const {kind, input, geometry: g} = plan;
  if (kind === 'helmholtz') {
    const {length, duct} = input;
    const n0 = (length - g.neck) / 2, n1 = n0 + g.neck;
    const c0 = (length - g.cavityLength) / 2, c1 = c0 + g.cavityLength;
    const base = duct + g.neckLength, top = base + g.cavityHeight;
    scene.bounds = {x: 0, y: 0, z: 0, length, width: 0, height: top};
    scene.surfaces.push({points: [[0,0,0],[length,0,0],[length,0,duct],[n1,0,duct],[n1,0,base],[c1,0,base],
      [c1,0,top],[c0,0,top],[c0,0,base],[n0,0,base],[n0,0,duct],[0,0,duct]], color: rgb.cavity, stroke: rgb.cavity, opacity: .38});
    scene.facts = [['风道长 × 净高', fmt(length) + ' × ' + fmt(duct) + ' mm'],
      ['颈口宽 × 颈长', fmt(g.neck) + ' × ' + fmt(g.neckLength) + ' mm'], ['侧支腔长 × 高', fmt(g.cavityLength) + ' × ' + fmt(g.cavityHeight) + ' mm']];
    scene.note = 'COMSOL 中的二维空气域，由直风道、颈口和侧支腔组成。';
  } else {
    const {tubeLength: length, tubeHeight: height} = ABSORBER_TUBE;
    scene.bounds = {x: 0, y: 0, z: 0, length, width: 0, height};
    scene.surfaces.push({points: [[0,0,0],[length,0,0],[length,0,height],[0,0,height]], color: rgb.cavity, stroke: rgb.cavity, opacity: .28});
    scene.facts = [['阻抗管长 × 净高', fmt(length) + ' × ' + fmt(height) + ' mm'], ['左端', '平面波端口'], ['右端', '等效阻抗边界']];
    scene.note = 'COMSOL 在橙色边界施加等效表面阻抗。圆孔、背腔或多孔层的影响由该边界描述。';
    scene.features.push({points: [[length,0,0],[length,0,height]], color: rgb.neck});
  }
  return scene;
}

export function modelGeometry(plan, detail = false, closed = false, solver = false) {
  const {kind, input, geometry: g} = plan;
  const scene = {surfaces: [], lines: [], features: [], facts: [], detail: ''};
  if (solver) return solverSection(plan, scene);
  const b = {x: 0, y: 0, z: 0, length: input.length, width: input.width, height: input.height};
  scene.bounds = b;
  if (kind === 'mpp' || kind === 'perforate') {
    const liner = kind === 'perforate';
    panel(scene, input, g, detail, liner && !detail ? input.duct : 0, liner);
    if (liner && !detail) {
      box(scene, 0, 0, 0, b.length, b.width, input.duct, 'shell', .16);
      scene.bounds = b;
      scene.note += ' 轴向铺设长度按可用安装长度显示。';
    } else if (!detail) scene.bounds = b;
  } else if (kind === 'porous') {
    box(scene, 0, 0, 0, b.length, b.width, g.thickness, 'fiber', .85);
    scene.facts = [['多孔层厚', fmt(g.thickness) + ' mm'], ['流阻率', fmt(g.resistivity) + ' Pa·s/m²']];
    scene.note = '均匀多孔层和安装包络。';
  } else if (kind === 'helmholtz') {
    box(scene, 0, 0, 0, b.length, b.width, input.duct, 'shell', .16);
    box(scene, (b.length - g.neck) / 2, 0, input.duct, g.neck, b.width, g.neckLength, 'neck', .55);
    box(scene, (b.length - g.cavityLength) / 2, 0, input.duct + g.neckLength, g.cavityLength, b.width, g.cavityHeight, 'cavity', .48);
    scene.facts = [['风道净高', fmt(input.duct) + ' mm'], ['颈口宽 × 颈长', fmt(g.neck) + ' × ' + fmt(g.neckLength) + ' mm'],
      ['腔体轴向长 × 高', fmt(g.cavityLength) + ' × ' + fmt(g.cavityHeight) + ' mm']];
    scene.note = '按给定宽度拉伸二维风道求解截面，显示风道、颈口和侧支腔的空气域。';
  } else {
    slit(scene, input, g, kind === 'coiled', detail, closed);
    if (!detail) {
      const packed = scene.bounds;
      outline(scene, packed.x, packed.y, packed.z, packed.length, packed.width, packed.height);
      packed.height = b.height;
    }
  }
  const {x, y, z, length, width, height} = scene.bounds;
  outline(scene, x, y, z, length, width, height);
  if (!detail) scene.facts.unshift(['安装包络', [b.length, b.width, b.height].map(fmt).join(' × ') + ' mm']);
  return scene;
}

export function connectModelView() {
  const dialog = document.getElementById('model-dialog');
  const canvas = document.getElementById('model-canvas');
  const context = canvas.getContext('2d');
  const detail = document.getElementById('model-detail');
  const designButton = document.getElementById('model-design');
  const solverButton = document.getElementById('model-solver');
  const roofButton = document.getElementById('model-roof');
  const routeButton = document.getElementById('model-route');
  const camera = {
    iso: document.getElementById('model-reset'),
    top: document.getElementById('model-top'),
    front: document.getElementById('model-front'),
  };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const zoomLabel = document.getElementById('model-zoom');
  let plan;
  let scene;
  let azimuth, elevation, zoom;
  let useDetail = false, closed = false, solver = false, showRoute = false;
  let frame;
  let pointer;

  function paint(time = performance.now()) {
    if (!dialog.open || !scene || !context) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    const b = scene.bounds;
    const cos = Math.cos(azimuth), sin = Math.sin(azimuth);
    const rise = Math.sin(elevation), side = Math.cos(elevation);
    function rotate([x, y, z]) {
      x -= b.x + b.length / 2;
      y -= b.y + b.width / 2;
      z -= b.z + b.height / 2;
      const depth = x * sin + y * cos;
      return [x * cos - y * sin, depth * rise - z * side, depth * side + z * rise];
    }
    const projected = corners(b.x, b.y, b.z, b.length, b.width, b.height).map(rotate);
    const axisSize = axis => Math.max(...projected.map(point => point[axis])) - Math.min(...projected.map(point => point[axis]));
    const fit = .81 * Math.min(width / Math.max(axisSize(0), 1e-6), height / Math.max(axisSize(1), 1e-6));
    const scale = zoom * Math.min(fit, width / Math.hypot(b.length, b.width, b.height) * 1.2);
    function project(point) {
      const [x, y, z] = rotate(point);
      return [width / 2 + x * scale, height / 2 + y * scale, z];
    }
    const surfaces = scene.surfaces.map(surface => {
      const points = surface.points.map(project);
      return {...surface, points, depth: points.reduce((sum, point) => sum + point[2], 0) / points.length};
    }).sort((a, b) => a.depth - b.depth);
    function path(points) {
      points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
      context.closePath();
    }
    for (const surface of surfaces) {
      context.beginPath();
      path(surface.points);
      for (const hole of surface.holes ?? []) path(hole.map(project));
      context.fillStyle = surface.color;
      context.globalAlpha = surface.opacity;
      context.fill('evenodd');
      if (surface.stroke) {
        context.globalAlpha = .61;
        context.strokeStyle = surface.stroke;
        context.stroke();
      }
    }
    context.globalAlpha = .72;
    context.strokeStyle = '#9baeca';
    context.setLineDash([4, 4]);
    context.beginPath();
    for (const line of scene.lines) {
      const [[x1,y1],[x2,y2]] = line.map(project);
      context.moveTo(x1,y1);
      context.lineTo(x2,y2);
    }
    context.stroke();
    context.setLineDash([]);
    for (const feature of scene.features) stroke(feature.points.map(project), feature.color, 4);
    if (showRoute && scene.route) {
      const route = scene.route.map(project);
      context.shadowColor = '#80eaff';
      context.shadowBlur = 11;
      stroke(route, '#b8f7ff', 2.7);
      if (!reducedMotion.matches) {
        const lengths = route.slice(1).map(([x,y], index) => Math.hypot(x - route[index][0], y - route[index][1]));
        const length = lengths.reduce((sum, value) => sum + value, 0);
        let remaining = (time % 1750) / 1750 * length;
        for (const [index, span] of lengths.entries()) {
          if (remaining >= span) { remaining -= span; continue; }
          const [x, y] = route[index];
          const end = route[index + 1];
          context.beginPath();
          context.arc(x + (end[0] - x) * remaining / span, y + (end[1] - y) * remaining / span, 4, 0, Math.PI * 2);
          context.fillStyle = '#fbffff';
          context.fill();
          break;
        }
      }
      context.shadowBlur = 0;
    }
    function stroke(points, color, thickness) {
      context.beginPath();
      points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
      context.strokeStyle = color;
      context.globalAlpha = 1;
      context.lineWidth = thickness;
      context.stroke();
      context.lineWidth = 1;
    }
  }

  function setCamera(view) {
    [azimuth, elevation] = {iso: [-.55, .63], front: [0, 0], top: [0, Math.PI / 2]}[view];
    zoom = 1;
    refreshCamera(view);
  }
  function refreshCamera(view) {
    for (const [name, button] of Object.entries(camera)) button.setAttribute('aria-pressed', String(name === view));
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    paint();
  }
  function turn(dx, dy) {
    if (solver) return;
    azimuth += dx;
    elevation = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, elevation + dy));
    refreshCamera();
  }
  function resize(factor) {
    zoom = Math.max(.55, Math.min(4.5, zoom * factor));
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    paint();
  }
  function animate() {
    cancelAnimationFrame(frame);
    function draw(time) {
      paint(time);
      if (dialog.open && showRoute && scene.route && !reducedMotion.matches) frame = requestAnimationFrame(draw);
    }
    draw(performance.now());
  }
  function render(resetView = true) {
    scene = modelGeometry(plan, useDetail, closed, solver);
    solverButton.hidden = !['mpp', 'porous', 'helmholtz'].includes(plan.kind);
    designButton.setAttribute('aria-pressed', String(!solver));
    solverButton.setAttribute('aria-pressed', String(solver));
    document.getElementById('model-view-label').textContent = solver ? 'COMSOL 求解截面 · mm' : '结构设计 · mm';
    camera.iso.hidden = solver;
    camera.top.hidden = solver;
    detail.hidden = !scene.detail;
    detail.textContent = useDetail ? '返回整体' : scene.detail;
    detail.setAttribute('aria-pressed', String(useDetail));
    roofButton.hidden = !scene.route || !useDetail;
    roofButton.textContent = closed ? '剖开盖板' : '显示盖板';
    roofButton.setAttribute('aria-pressed', String(closed));
    routeButton.hidden = !scene.route;
    routeButton.setAttribute('aria-pressed', String(showRoute));
    routeButton.textContent = showRoute ? '隐藏声程' : '显示声程';
    document.getElementById('model-preview-note').textContent = scene.note;
    const facts = scene.facts.map(([label, value]) => {
      const element = document.createElement('div');
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = label; definition.textContent = value;
      element.append(term, definition);
      return element;
    });
    document.getElementById('model-preview-facts').replaceChildren(...facts);
    if (resetView) setCamera(solver ? 'front' : 'iso');
    animate();
  }
  canvas.addEventListener('pointerdown', event => {
    if (solver || event.button !== 0 || pointer) return;
    canvas.setPointerCapture(event.pointerId);
    pointer = {id: event.pointerId, x: event.clientX, y: event.clientY};
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    turn((event.clientX - pointer.x) * .012, (event.clientY - pointer.y) * .012);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = null; canvas.classList.remove('dragging'); });
  canvas.addEventListener('wheel', event => { event.preventDefault(); resize(event.deltaY < 0 ? 1.12 : 1 / 1.12); }, {passive: false});
  const direction = {ArrowLeft: [-.12,0], ArrowRight: [.12,0], ArrowUp: [0,.12], ArrowDown: [0,-.12]};
  canvas.addEventListener('keydown', event => {
    if (!Object.hasOwn(direction, event.key)) return;
    event.preventDefault();
    turn(...direction[event.key]);
  });
  document.getElementById('model-in').addEventListener('click', () => resize(1.2));
  document.getElementById('model-out').addEventListener('click', () => resize(1 / 1.2));
  for (const [view, button] of Object.entries(camera)) button.addEventListener('click', () => setCamera(view));
  detail.addEventListener('click', () => { useDetail = !useDetail; render(); });
  roofButton.addEventListener('click', () => { closed = !closed; render(false); });
  routeButton.addEventListener('click', () => { showRoute = !showRoute; render(false); });
  designButton.addEventListener('click', () => { solver = false; render(); });
  solverButton.addEventListener('click', () => { solver = true; useDetail = false; render(); });
  dialog.addEventListener('close', () => cancelAnimationFrame(frame));
  reducedMotion.addEventListener('change', animate);
  new ResizeObserver(() => paint()).observe(canvas);

  return function show(next) {
    if (!next) return;
    plan = next;
    useDetail = closed = solver = showRoute = false;
    document.getElementById('model-preview-title').textContent = next.name;
    dialog.showModal();
    render();
  };
}
