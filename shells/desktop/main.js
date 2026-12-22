// Bethel desktop: one window onto the hosted app.
// Your data lives on the server; this app keeps only your sign-in cookie.
const { app, BrowserWindow, shell, Menu } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

function appUrl() {
  if (process.env.BETHEL_URL) return process.env.BETHEL_URL;
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, "shell.config.json"), "utf8")).url || "";
  } catch {
    return "";
  }
}

const URL_ = appUrl().replace(/\/+$/, "");
const ORIGIN = URL_ ? new URL(URL_).origin : "";
const STATE = () => path.join(app.getPath("userData"), "window.json");

function loadBounds() {
  try { return JSON.parse(fs.readFileSync(STATE(), "utf8")); } catch { return { width: 1280, height: 860 }; }
}

function showOffline(win) {
  win.loadFile(path.join(__dirname, "offline.html"), { query: { url: URL_ } });
}

function createWindow() {
  const win = new BrowserWindow({
    ...loadBounds(),
    minWidth: 380,
    minHeight: 560,
    title: "Bethel",
    backgroundColor: "#f4f6f7",
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: true },
  });
  win.once("ready-to-show", () => win.show());
  win.on("close", () => {
    try { fs.writeFileSync(STATE(), JSON.stringify(win.getBounds())); } catch {}
  });

  // Pinch never zooms the page; the board (Excalidraw) and the maps zoom themselves.
  win.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});
  // Cmd/Ctrl +, - and 0 zoom the page everywhere except on a board, where they are left to the canvas.
  // The board page marks <html data-board>; the shell reads it (keys must be decided at once, so the answer is kept fresh).
  let boardFlag = false;
  const readBoard = () => win.webContents.executeJavaScript("document.documentElement.hasAttribute('data-board')").then((v) => { boardFlag = v === true; }, () => { boardFlag = false; });
  const poll = setInterval(() => { if (!win.isDestroyed()) void readBoard(); }, 400);
  win.on("closed", () => clearInterval(poll));
  win.webContents.on("did-navigate", () => { boardFlag = false; });
  win.webContents.on("did-navigate-in-page", () => { boardFlag = false; void readBoard(); });
  const onBoard = () => boardFlag;
  const zoomPage = (dir) => {
    const wc = win.webContents;
    wc.setZoomLevel(dir === 0 ? 0 : Math.max(-3, Math.min(5, wc.getZoomLevel() + dir)));
  };
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type !== "keyDown" || !(input.meta || input.control) || input.alt) return;
    const dir = input.key === "=" || input.key === "+" ? 0.5 : input.key === "-" || input.key === "_" ? -0.5 : input.key === "0" ? 0 : null;
    if (dir === null || onBoard()) return;
    e.preventDefault();
    zoomPage(dir);
  });
  win.zoomPage = zoomPage;
  win.onBoard = onBoard;

  // Links to other sites open in your browser, not in this window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(ORIGIN)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (ORIGIN && !url.startsWith(ORIGIN) && !url.startsWith("file:")) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
  win.webContents.on("did-fail-load", (_e, code, _desc, url, isMain) => {
    if (isMain && code !== -3 && !url.startsWith("file:")) showOffline(win);
  });

  if (URL_) win.loadURL(URL_);
  else showOffline(win);
}

app.whenReady().then(() => {
  if (process.platform === "darwin") {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: "appMenu" }, { role: "editMenu" },
      { label: "View", submenu: [{ role: "reload" }, { role: "togglefullscreen" }, { type: "separator" }, 
        { label: "Actual Size", click: (_m, w) => { if (w && !w.onBoard()) w.zoomPage(0); } },
        { label: "Zoom In", click: (_m, w) => { if (w && !w.onBoard()) w.zoomPage(0.5); } },
        { label: "Zoom Out", click: (_m, w) => { if (w && !w.onBoard()) w.zoomPage(-0.5); } }] },
      { label: "Go", submenu: [
        { label: "Back", accelerator: "Cmd+[", click: (_m, w) => w?.webContents.navigationHistory.goBack() },
        { label: "Forward", accelerator: "Cmd+]", click: (_m, w) => w?.webContents.navigationHistory.goForward() },
      ] },
      { role: "windowMenu" },
    ]));
  }
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
