// Looks at a page the way a careful reader would and lists what is broken.
//
// check.py loads this file next to a frame that holds the page, once per pass:
//   steps   every view and every step, 1440 px wide
//   dark    the same, with the Dark switch on
//   phone   every view and every step, 390 px wide
// Each finding is one line, "<where>: <what>", in <pre id="findings">.
//
// It finds: TODOs; ids, line groups and state keys the scene does not have; steps
// without their texts; code refs without lines; API or YAML that do not match the
// steps; black markers; an empty narration; text that is off the scene, wider than its
// box, on other text or faint; arrows that start or end on no box; light surfaces in
// dark; a page wider than a phone.

const LIMIT = {
  contrast: 3,          // text with less contrast against its background is faint
  slack: 1,             // a text may stick out of its box or the scene by this much, in scene units
  overlap: 0.3,         // two texts overlap when they share this part of the shorter one's height
  arrowGap: 10,         // an arrow's end may be this far from a box, in scene units
  lightSurface: 0.6,    // in dark, a surface brighter than this (luminance)...
  surfaceArea: 5000,    // ...and larger than this, in px², was left light
};

let win, doc, page, scene;      // the framed window, its document, its data (window.__page), its drawing
const findings = new Map();     // what is wrong -> the places it shows on

addEventListener("load", async () => {
  win = document.getElementById("page").contentWindow;
  doc = win.document;
  page = win.__page;
  scene = doc.getElementById("scene");
  await doc.fonts.ready;
  if (page) {
    freezeMotion();
    passes[PASS]();     // PASS is set by the page check.py writes
  } else {
    report("page", "the engine did not start");
  }
  writeFindings();
});

const passes = {
  steps() {
    checkData();
    everyPlace((where, isStep) => {
      checkPage(where, false);
      if (isStep) checkScene(where, false);
    });
  },
  dark() {
    const button = doc.getElementById("dark-btn");
    if (!button) return report("page", "no Dark switch");
    button.click();
    everyPlace((where, isStep) => {
      checkPage(where, true);
      if (isStep) checkScene(where, true);
    });
  },
  phone() {
    everyPlace((where) => {
      const wide = doc.documentElement.scrollWidth;
      if (wide > win.innerWidth + 1) report(where, `phone: the page is ${wide} px wide on a ${win.innerWidth} px screen`);
    });
  },
};

// Goes to every place a reader can be: each step of each flow, and each other view.
function everyPlace(visit) {
  for (const view of page.VIEWS) {
    const flow = page.FLOWS[view];
    if (!flow) {
      page.go(view);
      visit(view, false);
      continue;
    }
    flow.steps.forEach((_, i) => {
      page.go(view, i);
      visit(`${view}/${i + 1}`, true);
    });
  }
}

function report(where, what) {
  const places = findings.get(what) || [];
  if (!places.includes(where)) places.push(where);
  findings.set(what, places);
}

function writeFindings() {
  const pre = document.createElement("pre");
  pre.id = "findings";
  pre.textContent = [...findings].map(([what, places]) => {
    const more = places.length > 5 ? ` +${places.length - 5}` : "";
    return `${places.slice(0, 5).join(" ")}${more}: ${what}`;
  }).join("\n");
  document.body.append(pre);
}

// A step must be measured as it ends, not halfway through a transition.
function freezeMotion() {
  const still = doc.createElement("style");
  still.textContent = "*, *::before, *::after { transition: none !important; animation: none !important; }";
  doc.head.append(still);
}


// ---- The data: does everything the steps name exist?

function checkData() {
  const noElement = (id) => !doc.getElementById(id);
  const noLine = (name) => !scene.querySelector(`[data-line="${name}"]`);
  const noState = (key) => !(key in page.BASE);

  if (doc.documentElement.innerHTML.includes("TODO")) report("page", "TODO left");
  for (const id of Object.keys(page.TEXT)) if (noElement(id)) report("TEXT", `no element #${id}`);
  for (const name of Object.keys(page.LINES)) if (noLine(name)) report("LINES", `no data-line="${name}" in the scene`);

  // A flag on the scene, like data-on="guest=frozen, bug!=1", may only name keys of BASE.
  for (const el of scene.querySelectorAll("[data-on], [data-active], [data-dim], [data-ghost]")) {
    for (const flag of ["on", "active", "dim", "ghost"]) {
      const rule = el.dataset[flag] || "";
      const keys = rule.split(/[\s,]+/).filter(Boolean).map((term) => term.split(/!?=/)[0]);
      for (const key of keys) if (noState(key)) report("scene", `data-${flag}="${rule}" uses "${key}", which BASE does not have`);
    }
  }

  for (const [name, flow] of Object.entries(page.FLOWS)) {
    flow.steps.forEach((step, i) => {
      const where = `${name}/${i + 1}`;
      for (const field of ["short", "title", "body"]) if (!step[field]) report(where, `no ${field}`);
      if (step.tag && !page.TAGS[step.tag]) report(where, `tag "${step.tag}" is not in TAGS`);
      for (const key of Object.keys(step.s || {})) if (noState(key)) report(where, `state key "${key}" is not in BASE`);
      for (const id of Object.keys(step.text || {})) if (noElement(id)) report(where, `no element #${id}`);
      for (const line of Object.keys(step.lines || {})) if (noLine(line)) report(where, `no data-line="${line}" in the scene`);
      for (const ref of step.code || []) {
        const isLinkOrDoc = /^https?:|\.(md|adoc|rst|txt)$/.test(ref), hasLines = /:\d+(-\d+)?$/.test(ref);
        if (!isLinkOrDoc && !hasLines) report(where, `code ref "${ref}" has no lines`);
      }
    });

    const api = page.API && page.API[name];
    if (api && api.length !== flow.steps.length) report(name, `API has ${api.length} steps, the flow ${flow.steps.length}`);

    for (const object of (page.YAML && page.YAML[name]) || []) {
      const title = `YAML ${object.kind} ${object.name}`;
      const deltas = Object.entries(object.steps || {});
      for (const [step] of deltas) if (Number(step) > flow.steps.length) report(name, `${title}: a delta at step ${step}, past the last step`);
      const hasRest = deltas.some(([, delta]) => [].concat(delta).some((line) => line.rest));
      if (!object.full && !hasRest) report(name, `${title}: no rest delta and no full text; is it whole in Everything?`);
    }
  }

  for (const path of doc.querySelectorAll("marker path")) {
    if (style(path).fill === "rgb(0, 0, 0)") report("markers", `#${path.parentNode.id} renders black`);
  }
}


// ---- The scene at one step: its texts against its boxes, and its arrows.

function checkScene(where, dark) {
  if (!dark && !doc.getElementById("ph-title").textContent) report(where, "empty narration");

  const view = scene.viewBox.baseVal;
  // A box is a shape big enough to hold something, and not the scene's own background.
  const boxes = [...scene.querySelectorAll("rect, circle, ellipse, polygon")].filter(isShown).map(boxOf)
    .filter((box) => box.x2 - box.x1 > 4 && box.y2 - box.y1 > 4 && area(box) < 0.5 * view.width * view.height);
  const texts = [...scene.querySelectorAll("text")].filter((text) => text.textContent.trim() && isShown(text)).map(boxOf);
  // A text belongs to the smallest box around its center.
  const boxAround = (text) => boxes
    .filter((box) => distance((text.x1 + text.x2) / 2, (text.y1 + text.y2) / 2, box) === 0)
    .sort((a, b) => area(a) - area(b))[0];

  for (const text of texts) {
    const home = boxAround(text), name = `"${label(text.el)}"`;

    const ink = rgba(style(text.el).fill), under = home ? rgba(style(home.el).fill) : backdrop(scene);
    if (isSolid(ink) && isSolid(under) && contrast(ink, under) < LIMIT.contrast) {
      report(where, `${dark ? "dark: " : ""}${name} is faint on its background (${contrast(ink, under).toFixed(1)}:1)`);
    }
    if (dark) continue;

    const sticksOut = (outer) => text.x1 < outer.x1 - LIMIT.slack || text.x2 > outer.x2 + LIMIT.slack;
    const sceneBox = { x1: view.x, y1: view.y, x2: view.x + view.width, y2: view.y + view.height };
    const offScene = sticksOut(sceneBox) || text.y1 < sceneBox.y1 - LIMIT.slack || text.y2 > sceneBox.y2 + LIMIT.slack;
    if (offScene) report(where, `${name} runs off the scene`);
    if (home && sticksOut(home)) report(where, `${name} is wider than its box`);
  }
  if (dark) return;

  texts.forEach((a, i) => {
    for (const b of texts.slice(i + 1)) {
      const sharedWidth = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
      const sharedHeight = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
      const shorter = Math.min(a.y2 - a.y1, b.y2 - b.y1);
      if (sharedWidth > 2 && sharedHeight > LIMIT.overlap * shorter) report(where, `"${label(a.el)}" overlaps "${label(b.el)}"`);
    }
  });

  for (const arrow of scene.querySelectorAll(".ctrl-path path, .io-track, .switch-line, .plug-line")) {
    if (!isShown(arrow)) continue;
    const toScene = sceneMatrix(arrow), kind = arrow.getAttribute("class") || "ctrl-path";
    const [start, end] = endsOf(arrow);
    for (const [verb, [x, y]] of [["starts", start], ["ends", end]]) {
      const point = new win.DOMPoint(x, y).matrixTransform(toScene);
      if (boxes.some((box) => distance(point.x, point.y, box) <= LIMIT.arrowGap)) continue;
      report(where, `${kind} ${verb} on no box, at ${Math.round(point.x)},${Math.round(point.y)}`);
    }
  }
}

// The two ends of a line or a path, in its own coordinates.
function endsOf(el) {
  if (el.tagName === "line") return [[el.x1.baseVal.value, el.y1.baseVal.value], [el.x2.baseVal.value, el.y2.baseVal.value]];
  return [0, el.getTotalLength()].map((length) => el.getPointAtLength(length)).map((point) => [point.x, point.y]);
}


// ---- The page around the scene: light surfaces in dark, faint text.

function checkPage(where, dark) {
  for (const el of doc.querySelectorAll(".page *, .drawer *")) {
    if (el.closest("svg") || !el.getClientRects().length || !isShown(el)) continue;

    const size = el.getBoundingClientRect(), surface = rgba(style(el).backgroundColor);
    const isLightSurface = el.tagName !== "BUTTON" && isSolid(surface)
      && luminance(surface) > LIMIT.lightSurface && size.width * size.height > LIMIT.surfaceArea;
    if (dark && isLightSurface) {
      report(where, `dark: light surface ${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${[...el.classList].join(".")}`);
    }

    const hasOwnText = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
    const ratio = contrast(rgba(style(el).color), backdrop(el));
    if (hasOwnText && ratio < LIMIT.contrast) {
      report(where, `${dark ? "dark: " : ""}faint text "${el.textContent.trim().slice(0, 40)}" (${ratio.toFixed(1)}:1)`);
    }
  }
}


// ---- Elements

const style = (el) => win.getComputedStyle(el);

const label = (el) => (el.textContent || el.id || el.getAttribute("d") || "").trim().replace(/\s+/g, " ").slice(0, 40);

function isShown(el) {
  for (let e = el; e && e.nodeType === 1; e = e.parentNode) {
    const s = style(e);
    if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.05) return false;
  }
  return true;
}


// ---- Geometry, in the scene's own coordinates (its viewBox), so a moved group does not matter

const sceneMatrix = (el) => scene.getScreenCTM().inverse().multiply(el.getScreenCTM());

function boxOf(el) {
  const b = el.getBBox(), toScene = sceneMatrix(el);
  const corners = [[b.x, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height], [b.x + b.width, b.y]]
    .map(([x, y]) => new win.DOMPoint(x, y).matrixTransform(toScene));
  const xs = corners.map((p) => p.x), ys = corners.map((p) => p.y);
  return { el, x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

const area = (box) => (box.x2 - box.x1) * (box.y2 - box.y1);

// How far a point is from a box; 0 when it is inside.
const distance = (x, y, box) => Math.hypot(Math.max(box.x1 - x, 0, x - box.x2), Math.max(box.y1 - y, 0, y - box.y2));


// ---- Colors

// A CSS color as [red, green, blue, alpha] bytes, whatever syntax the browser reports it in.
const onePixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
function rgba(color) {
  onePixel.clearRect(0, 0, 1, 1);
  onePixel.fillStyle = "#0000";
  onePixel.fillStyle = color;
  onePixel.fillRect(0, 0, 1, 1);
  return [...onePixel.getImageData(0, 0, 1, 1).data];
}

const isSolid = (color) => color[3] > 128;

// The first solid background behind an element: its own, else an ancestor's, else white.
function backdrop(el) {
  for (let e = el; e && e.nodeType === 1; e = e.parentNode) {
    const color = rgba(style(e).backgroundColor);
    if (isSolid(color)) return color;
  }
  return [255, 255, 255, 255];
}

// Relative luminance and contrast ratio, as WCAG defines them.
function luminance([red, green, blue]) {
  const linear = (byte) => {
    const v = byte / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

function contrast(a, b) {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}
