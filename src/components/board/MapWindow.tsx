"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as MlMap, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ownPlace, type Section } from "@/lib/board/spec";
import { unproject, worldSize, toWorld, fromWorld, type View } from "@/lib/board/geo";
import { addPin, type Api, type El, getState, mapArea, marksOf, setState, showView } from "./scene";
import type { MapMode } from "./OnBoard";
import { tr } from "@/lib/i18n";

/* The live map behind a map section. The whiteboard is transparent over the section's window and a MapLibre
   map sits underneath, moved every frame to match where the board has been scrolled and zoomed. In "move"
   mode a sheet over the window takes the drags and the wheel, and moves the map (and the marks) instead. */

export const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
export const MAP_CREDIT = "OpenFreeMap © OpenMapTiles · Data © OpenStreetMap contributors";
// the shape of the land: free elevation tiles (Mapzen's, kept by AWS Open Data), no key
export const RELIEF_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
export const RELIEF_CREDIT = "Terrain: Mapzen terrain tiles, AWS Open Data";
export const credit = (live: boolean, relief: boolean) => [live ? MAP_CREDIT : "", relief ? RELIEF_CREDIT : ""].filter(Boolean).join(" · ");
const PLAIN: StyleSpecification = { version: 8, sources: {}, layers: [{ id: "paper", type: "background", paint: { "background-color": "#f2efe9" } }] };
// what a Bronze Age founder would not have found on the ground
const MODERN = /^(transportation|transportation_name|building|aeroway|aerodrome_label|poi|housenumber|place|boundary|park)$/;
export const Z_MIN = 0.5;
export const Z_MAX = 17;

let stylePromise: Promise<{ style: StyleSpecification; live: boolean }> | null = null;
/** The map's style, fetched once. If the tiles cannot be reached the map is plain paper and the board still works. */
export function loadStyle(): Promise<{ style: StyleSpecification; live: boolean }> {
  stylePromise ||= fetch(MAP_STYLE)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((style: StyleSpecification) => ({ style, live: true }))
    .catch(() => ({ style: PLAIN, live: false }));
  return stylePromise;
}

type Lib = typeof import("maplibre-gl");
let contourTiles: Promise<string | null> | null = null;
/** Contour lines are worked out in the browser from the elevation tiles. Null if that cannot be set up. */
function contours(maplibre: Lib): Promise<string | null> {
  contourTiles ||= import("maplibre-contour")
    .then(({ default: mlcontour }) => {
      const dem = new mlcontour.DemSource({ url: RELIEF_TILES, encoding: "terrarium", maxzoom: 13, worker: true, cacheSize: 100, timeoutMs: 10000 });
      dem.setupMaplibre(maplibre as unknown as Parameters<typeof dem.setupMaplibre>[0]);
      // zoom: [fine lines, heavy lines], in metres
      return dem.contourProtocolUrl({ thresholds: { 8: [500, 2500], 9: [200, 1000], 11: [100, 500], 12: [50, 200], 13: [20, 100], 14: [10, 50] }, elevationKey: "ele", levelKey: "level", contourLayer: "contours" });
    })
    .catch(() => null);
  return contourTiles;
}

type AnyLayer = StyleSpecification["layers"][number];
/** The style as this map shows it: today's towns and roads taken out unless asked for, hills and contour lines put in if asked for. */
function dress(style: StyleSpecification, modern: boolean, relief: boolean, lines: string | null): StyleSpecification {
  let layers = modern ? style.layers : style.layers.filter((l) => !MODERN.test((l as { "source-layer"?: string })["source-layer"] || ""));
  if (!relief) return { ...style, layers };
  const sources = { ...style.sources, "bethel-dem": { type: "raster-dem" as const, tiles: [RELIEF_TILES], tileSize: 256, maxzoom: 15, encoding: "terrarium" as const } } as StyleSpecification["sources"];
  const shade = { id: "bethel-hills", type: "hillshade", source: "bethel-dem", paint: { "hillshade-exaggeration": 0.45, "hillshade-shadow-color": "#5a4a3a", "hillshade-accent-color": "#8a7a66" } } as AnyLayer;
  // the hills lie on the land and under the water, the roads and the names
  const sl = (l: AnyLayer) => (l as { "source-layer"?: string })["source-layer"] || "";
  let at = layers.findIndex((l) => /^water/.test(sl(l)) || l.type === "line" || l.type === "symbol");
  if (at < 0) at = layers.length;
  layers = [...layers.slice(0, at), shade, ...layers.slice(at)];
  if (lines) {
    (sources as Record<string, unknown>)["bethel-contours"] = { type: "vector", tiles: [lines], maxzoom: 15 };
    const font = (layers.find((l) => l.type === "symbol" && (l.layout as { "text-font"?: string[] } | undefined)?.["text-font"])?.layout as { "text-font"?: string[] } | undefined)?.["text-font"];
    const drawn: AnyLayer[] = [
      { id: "bethel-contour-lines", type: "line", source: "bethel-contours", "source-layer": "contours", paint: { "line-color": "rgba(120, 84, 40, 0.55)", "line-width": ["match", ["get", "level"], 1, 1.2, 0.5] } } as AnyLayer,
    ];
    if (style.glyphs && font)
      drawn.push({ id: "bethel-contour-names", type: "symbol", source: "bethel-contours", "source-layer": "contours", filter: [">", ["get", "level"], 0], layout: { "symbol-placement": "line", "text-size": 10, "text-field": ["concat", ["number-format", ["get", "ele"], {}], " m"], "text-font": font }, paint: { "text-color": "#6b4a22", "text-halo-color": "rgba(255,255,255,.85)", "text-halo-width": 1.2 } } as AnyLayer);
    const sym = layers.findIndex((l) => l.type === "symbol");
    layers = sym < 0 ? [...layers, ...drawn] : [...layers.slice(0, sym), ...drawn, ...layers.slice(sym)];
  }
  return { ...style, sources, layers };
}

/** A picture of the map for a view, the size of the section's window, for downloads and the Examiner. Null if it cannot be made. */
export async function mapPicture(view: View, width: number, height: number, modern: boolean, relief: boolean, scale: number): Promise<HTMLCanvasElement | null> {
  const { style, live } = await loadStyle();
  if (!live && !relief) return null;
  const maplibre = (await import("maplibre-gl")).default;
  const lines = relief ? await contours(maplibre as unknown as Lib) : null;
  const div = document.createElement("div");
  div.style.cssText = `position:fixed;left:-99999px;top:0;width:${width}px;height:${height}px`;
  document.body.appendChild(div);
  try {
    const map = new maplibre.Map({ container: div, style: dress(style, modern, relief, lines), center: [view.lon, view.lat], zoom: view.z, interactive: false, attributionControl: false, pixelRatio: scale, canvasContextAttributes: { preserveDrawingBuffer: true }, fadeDuration: 0 });
    await new Promise<void>((done) => {
      const t = setTimeout(done, 9000);
      map.once("idle", () => { clearTimeout(t); done(); });
    });
    const copy = document.createElement("canvas");
    copy.width = map.getCanvas().width;
    copy.height = map.getCanvas().height;
    copy.getContext("2d")!.drawImage(map.getCanvas(), 0, 0);
    map.remove();
    return copy;
  } catch {
    return null;
  } finally {
    div.remove();
  }
}

export function MapWindow({ api, section, host, mode, setMode }: { api: Api; section: Section; host: React.RefObject<HTMLDivElement | null>; mode: MapMode; setMode: (m: MapMode) => void }) {
  const under = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const [liveTiles, setLiveTiles] = useState(true);
  const [modern, setModern] = useState(false);
  const [relief, setRelief] = useState(!!getState(api, section.id).relief);
  const [far, setFar] = useState(false);
  const base = useRef<StyleSpecification | null>(null);
  const lib = useRef<Lib | null>(null);
  const my = mode?.sid === section.id ? mode.mode : null;

  useEffect(() => {
    let gone = false;
    let raf = 0;
    let last = "";
    void (async () => {
      const [{ default: maplibre }, loaded] = await Promise.all([import("maplibre-gl"), loadStyle()]);
      if (gone || !under.current) return;
      base.current = loaded.style;
      lib.current = maplibre as unknown as Lib;
      const on = !!getState(api, section.id).relief;
      const lines = on ? await contours(lib.current) : null;
      if (gone || !under.current) return;
      setLiveTiles(loaded.live);
      const v = getState(api, section.id).view || { lon: section.lon, lat: section.lat, z: 5 };
      map.current = new maplibre.Map({ container: under.current, style: dress(loaded.style, false, on, lines), center: [v.lon, v.lat], zoom: v.z, interactive: false, attributionControl: false, minZoom: -2, maxZoom: 22, renderWorldCopies: true, fadeDuration: 0 });
      const frame = () => {
        raf = requestAnimationFrame(frame);
        const area = mapArea(api, section.id);
        const view = getState(api, section.id).view;
        const box = host.current;
        const m = map.current;
        if (!area || !view || !box || !m || !under.current || !sheet.current) return;
        // a map with no place of its own yet says so until the student has found one
        const lost = ownPlace(section) && view.z < 3 && !(getState(api, section.id).pins || []).length;
        setFar((f) => (f === lost ? f : lost));
        const want = !!getState(api, section.id).relief;
        setRelief((r) => (r === want ? r : want));
        const a = api.getAppState();
        const zoom = a.zoom.value;
        // the window on screen, cut to what is visible
        const l = Math.max(0, (area.x + a.scrollX) * zoom);
        const t = Math.max(0, (area.y + a.scrollY) * zoom);
        const r = Math.min(box.clientWidth, (area.x + area.width + a.scrollX) * zoom);
        const b = Math.min(box.clientHeight, (area.y + area.height + a.scrollY) * zoom);
        const mz = view.z + Math.log2(zoom);
        const shown = r - l > 4 && b - t > 4 && mz >= -2;
        const key = shown ? [l, t, r, b, zoom, view.lon, view.lat, view.z].map((n) => n.toFixed(3)).join() : "hidden";
        if (key === last) return;
        const resized = last.split(",").slice(0, 4).join() !== key.split(",").slice(0, 4).join();
        last = key;
        for (const el of [under.current, sheet.current]) {
          el.style.display = shown ? "block" : "none";
          if (shown) Object.assign(el.style, { left: `${l}px`, top: `${t}px`, width: `${r - l}px`, height: `${b - t}px` });
          // a map scrolled half away keeps its switches clear of the drawing tools along the top
          el.style.setProperty("--clear", t === 0 ? "64px" : "0px");
        }
        if (!shown) return;
        if (resized) m.resize();
        const c = unproject(view, area, (l + r) / 2 / zoom - a.scrollX, (t + b) / 2 / zoom - a.scrollY);
        m.jumpTo({ center: [c.lon, c.lat], zoom: mz });
      };
      raf = requestAnimationFrame(frame);
    })();
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, section.id]);

  useEffect(() => {
    let gone = false;
    void (async () => {
      const lines = relief && lib.current ? await contours(lib.current) : null;
      if (!gone && map.current && base.current) map.current.setStyle(dress(base.current, modern, relief, lines));
    })();
    return () => {
      gone = true;
    };
  }, [modern, relief]);

  // "move" and "pin": the sheet over the window takes the pointer
  const drag = useRef<{ x: number; y: number; view: View; marks: Map<string, El>; moved: boolean } | null>(null);
  // two fingers on the map: where each is now, and how they stood when the second came down
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ gap: number; at: { x: number; y: number } } | null>(null);
  const two = () => {
    const [a, b] = [...fingers.current.values()];
    return { gap: Math.hypot(a.x - b.x, a.y - b.y) || 1, at: scenePoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }) };
  };
  /** The view that puts the ground seen at scene point `from` (in `view`) under scene point `to`, at zoom z. */
  const about = (view: View, area: { x: number; y: number; width: number; height: number }, from: { x: number; y: number }, to: { x: number; y: number }, z: number): View => {
    const place = unproject(view, area, from.x, from.y);
    const w = toWorld(place.lon, place.lat);
    const size = worldSize(z);
    return { ...fromWorld(w.x - (to.x - area.x - area.width / 2) / size, w.y - (to.y - area.y - area.height / 2) / size), z };
  };
  const scenePoint = (e: { clientX: number; clientY: number }) => {
    const a = api.getAppState();
    const box = host.current!.getBoundingClientRect();
    return { x: (e.clientX - box.left) / a.zoom.value - a.scrollX, y: (e.clientY - box.top) / a.zoom.value - a.scrollY };
  };
  function down(e: React.PointerEvent) {
    const view = getState(api, section.id).view;
    if (!my || !view) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size === 2 && my === "move") {
      // start again from the map as it now stands, so the pinch takes over from the drag without a jump
      drag.current = { x: e.clientX, y: e.clientY, view, marks: marksOf(api, section.id), moved: true };
      pinch.current = two();
      return;
    }
    if (fingers.current.size > 1) return;
    drag.current = { x: e.clientX, y: e.clientY, view, marks: marksOf(api, section.id), moved: false };
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || my !== "move") return;
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const area = mapArea(api, section.id);
    if (pinch.current && fingers.current.size === 2 && area) {
      const now = two();
      const z = Math.max(Z_MIN, Math.min(Z_MAX, d.view.z + Math.log2(now.gap / pinch.current.gap)));
      showView(api, section.id, d.view, d.marks, about(d.view, area, pinch.current.at, now.at, z), false);
      return;
    }
    if (pinch.current) return;
    const zoom = api.getAppState().zoom.value;
    const size = worldSize(d.view.z);
    const c = toWorld(d.view.lon, d.view.lat);
    const to = fromWorld(c.x - (e.clientX - d.x) / zoom / size, c.y - (e.clientY - d.y) / zoom / size);
    d.moved = true;
    showView(api, section.id, d.view, d.marks, { ...to, z: d.view.z }, false);
  }
  function up(e: React.PointerEvent) {
    const d = drag.current;
    fingers.current.delete(e.pointerId);
    // a pinch ends when the last finger lifts; one finger left behind does not start dragging from nowhere
    if (pinch.current && fingers.current.size) return;
    pinch.current = null;
    drag.current = null;
    if (!d) return;
    if (my === "pin") {
      const area = mapArea(api, section.id);
      const p = scenePoint(e);
      if (area) {
        const at = unproject(d.view, area, p.x, p.y);
        addPin(api, section, at.lon, at.lat);
      }
      setMode(null);
    } else if (d.moved) {
      const now = getState(api, section.id).view!;
      showView(api, section.id, d.view, d.marks, now, true);
    }
  }
  function wheel(e: React.WheelEvent) {
    const view = getState(api, section.id).view;
    const area = mapArea(api, section.id);
    if (my !== "move" || !view || !area) return;
    const z = Math.max(Z_MIN, Math.min(Z_MAX, view.z - e.deltaY * 0.0025));
    // keep the place under the pointer where it is
    const p = scenePoint(e);
    showView(api, section.id, view, marksOf(api, section.id), about(view, area, p, p, z), false);
  }

  return (
    <>
      <div ref={under} className="map-under" data-map={section.id} />
      <div ref={sheet} className={`map-sheet ${my || ""}`} data-map-sheet={section.id}>
        <div className="map-grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel} />
        <div className="map-tools">
          <label title={tr("Shade the hills and draw contour lines")}><input type="checkbox" checked={relief} onChange={(e) => setState(api, section.id, { relief: e.target.checked })} />{" "}{tr("Relief")}</label>
          <label title={tr("Show today's towns, roads and borders")}><input type="checkbox" checked={modern} onChange={(e) => setModern(e.target.checked)} />{" "}{tr("Modern places")}</label>
        </div>
        {far && <div className="map-note">{tr("This exercise is about a place of your own. Find it first: type its name or its latitude and longitude above the map, or press \"Where I am\".")}</div>}
        {my === "move" && !far && <div className="map-note">{tr("Drag the map; scroll or pinch to zoom. Your marks stay on the ground they were drawn on.")}</div>}
        {!liveTiles && !far && my !== "move" && <div className="map-note">{tr("The map could not be loaded, so this window is plain paper{hills} for now. Your marks are safe and still sit on the right ground.", { hills: relief ? tr(" with the hills drawn on it") : "" })}</div>}
        <div className="map-credit">{credit(liveTiles, relief)}</div>
      </div>
    </>
  );
}
