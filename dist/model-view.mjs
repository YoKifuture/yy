const rgb = {
  plate: '#4696b4', cavity: '#57d9cd', fiber: '#cfab70', channel: '#69e0cd', neck: '#efaa72', shell: '#9cb2cf', hole: '#122632',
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
  return sides[1];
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
  const plateFace = box(scene, base, 0, plateZ, viewLength, viewWidth, g.plate, 'plate', .94);
  plateFace.holes = perforations(viewLength, viewWidth, plateZ + g.plate, g.hole, pitch, detail, base);
  scene.bounds = {x: base, y: 0, z, length: viewLength, width: viewWidth, height: g.plate + g.depth};
  scene.facts = [['板厚', fmt(g.plate) + ' mm'], ['净背腔', fmt(g.depth) + ' mm'],
    ['孔径', fmt(g.hole) + ' mm'], ['开孔率', fmt(g.ratio * 100) + '%']];
  scene.note = detail ? '圆孔采用方形排列，节距由开孔率换算。' : '圆孔采用等效方形排列。整体视图可能省略部分小孔，可切换局部孔阵。';
  scene.detail = '局部孔阵';
}

function slit(scene, input, g, folded, detail) {
  const length = Math.max(input.length, input.width);
  const width = Math.min(input.length, input.width);
  const wall = input.wall;
  const columns = Math.floor(length / g.cellLength);
  const rows = Math.floor(width / g.cellWidth);
  const bounds = {x: 0, y: 0, z: 0, length: detail ? g.cellLength : length, width: detail ? g.cellWidth : width, height: g.gap + 2 * wall};
  scene.bounds = bounds;
  const stride = detail ? 1 : Math.max(1, Math.ceil(Math.sqrt(g.cells / 70)));
  for (let i = 0; i < (detail ? 1 : columns); i += stride) {
    for (let j = 0; j < (detail ? 1 : rows); j += stride) {
      const x = i * g.cellLength + wall;
      const y = j * g.cellWidth + wall;
      box(scene, x, y, wall, g.run + g.gap, g.breadth, g.gap, 'channel');
      box(scene, x, y, wall + g.gap, g.gap, g.breadth, wall, 'neck', .58);
      if (folded) {
        const turn = x + g.run + g.gap;
        box(scene, turn, y, wall, g.breadth / 2, 2 * g.breadth + wall, g.gap, 'channel');
        box(scene, x, y + g.breadth + wall, wall, g.run + g.gap, g.breadth, g.gap, 'channel');
      }
    }
  }
  scene.facts = [['声程', fmt(g.pathMM) + ' mm'], ['通道净宽 × 净高', fmt(g.breadth) + ' × ' + fmt(g.gap) + ' mm'],
    ['单元平面', fmt(g.cellLength) + ' × ' + fmt(g.cellWidth) + ' mm'], ['阵列', columns + ' × ' + rows]];
  scene.note = '剖开盖板，青色为通道空气域，橙色为入口。' + (folded ? '拐弯按等效几何绘制。' : '')
    + (!detail && stride > 1 ? '阵列按间隔抽样显示。' : '');
  scene.detail = '单元剖视';
}

export function modelGeometry(plan, detail = false) {
  const {kind, input, geometry: g} = plan;
  const scene = {surfaces: [], lines: [], facts: [], detail: ''};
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
    slit(scene, input, g, kind === 'coiled', detail);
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
  let plan;
  let scene;
  let azimuth, elevation, zoom;
  let pointer;

  function paint() {
    if (!dialog.open || !scene || !context) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    const b = scene.bounds;
    const scale = zoom * .82 * Math.min(width, height) / Math.hypot(b.length, b.width, b.height);
    const cos = Math.cos(azimuth), sin = Math.sin(azimuth);
    const rise = Math.sin(elevation), side = Math.cos(elevation);
    function project([x, y, z]) {
      x -= b.x + b.length / 2;
      y -= b.y + b.width / 2;
      z -= b.z + b.height / 2;
      const depth = x * sin + y * cos;
      return [width / 2 + (x * cos - y * sin) * scale, height / 2 + (depth * rise - z * side) * scale, depth * side + z * rise];
    }
    const surfaces = scene.surfaces.map(surface => {
      const points = surface.points.map(project);
      return {...surface, points, depth: points.reduce((sum, point) => sum + point[2], 0) / points.length};
    }).sort((a, b) => a.depth - b.depth);
    function path(points) {
      context.beginPath();
      points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
      context.closePath();
    }
    for (const surface of surfaces) {
      path(surface.points);
      context.fillStyle = surface.color;
      context.globalAlpha = surface.opacity;
      context.fill();
      if (surface.stroke) {
        context.globalAlpha = .61;
        context.strokeStyle = surface.stroke;
        context.stroke();
      }
      if (surface.holes && rise > 0) {
        context.globalAlpha = 1;
        context.fillStyle = rgb.hole;
        for (const polygon of surface.holes) {
          path(polygon.map(project));
          context.fill();
        }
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
  }

  function reset() { azimuth = -.55; elevation = .63; zoom = 1.13; paint(); }
  function turn(dx, dy) {
    azimuth += dx;
    elevation = Math.max(-1.45, Math.min(1.45, elevation + dy));
    paint();
  }
  function resize(factor) { zoom = Math.max(.55, Math.min(4.5, zoom * factor)); paint(); }
  function render(useDetail) {
    scene = modelGeometry(plan, useDetail);
    detail.hidden = !scene.detail;
    detail.textContent = useDetail ? '返回整体' : scene.detail;
    detail.setAttribute('aria-pressed', String(useDetail));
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
    reset();
  }
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointer) return;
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
  document.getElementById('model-reset').addEventListener('click', reset);
  detail.addEventListener('click', () => render(detail.getAttribute('aria-pressed') !== 'true'));
  new ResizeObserver(paint).observe(canvas);

  return function show(next) {
    if (!next) return;
    plan = next;
    document.getElementById('model-preview-title').textContent = next.name;
    dialog.showModal();
    render(false);
  };
}
