const { app, BrowserWindow, ipcMain, shell, session } = require("electron");
const path = require("path");
const fs = require("fs");

function readJson(p){ try{ return JSON.parse(fs.readFileSync(p, "utf8")); }catch(_){ return null; } }
function loadConfig(){
  const bundled = readJson(path.join(__dirname, "app-config.json")) || {};
  // ملف app-config.json بجانب ملف EXE يتغلّب على المدمج: لتغيير الرابط دون إعادة البناء
  const dir = process.env.PORTABLE_EXECUTABLE_DIR;
  const external = dir ? (readJson(path.join(dir, "app-config.json")) || {}) : {};
  return Object.assign({ appName: "Etaar-D", url: "" }, bundled, external);
}
const cfg = loadConfig();
let ORIGIN = "";
try{ ORIGIN = new URL(cfg.url).origin; }catch(_){}

if(!app.requestSingleInstanceLock()){ app.quit(); }
app.setAppUserModelId("com.etaard.desktop");

let win = null;
function errorPage(desc){
  const html = '<meta charset="utf-8"><body style="font-family:sans-serif;text-align:center;padding:60px;direction:rtl">'
    + '<h2>تعذّر فتح البرنامج</h2><p>تأكد من اتصال الإنترنت ثم أعد المحاولة.</p><p style="color:#888;font-size:12px">' + String(desc || "") + '</p>'
    + '<p><a href="' + cfg.url + '" style="font-size:18px">إعادة المحاولة</a></p></body>';
  return "data:text/html;charset=utf-8," + encodeURIComponent(html);
}
function createWindow(){
  win = new BrowserWindow({
    width: 1280, height: 800, show: false, autoHideMenuBar: true, title: cfg.appName,
    backgroundColor: "#0b1a1f",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.once("ready-to-show", () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if(ORIGIN && url.startsWith(ORIGIN)) return { action: "allow" };
    shell.openExternal(url);              // واتساب والروابط الخارجية تُفتح في المتصفح الافتراضي
    return { action: "deny" };
  });
  win.webContents.on("did-fail-load", (e, code, desc, url, isMain) => {
    if(isMain && code !== -3 && !String(url).startsWith("data:")) win.loadURL(errorPage(desc));
  });
  if(!cfg.url){ win.loadURL(errorPage("لم يُحدَّد رابط البرنامج في app-config.json")); }
  else win.loadURL(cfg.url);
}

function trusted(e){
  try{
    const u = (e.senderFrame && e.senderFrame.url) || e.sender.getURL() || "";
    return !!ORIGIN && u.startsWith(ORIGIN);
  }catch(_){ return false; }
}
ipcMain.handle("desk:printers", async (e) => {
  if(!trusted(e)) return [];
  const list = await e.sender.getPrintersAsync();
  return list.map(p => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }));
});
ipcMain.handle("desk:print", (e, o) => new Promise((resolve) => {
  if(!trusted(e)) return resolve({ ok: false, why: "untrusted" });
  const clamp = (v, lo, hi, d) => { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  const opt = { silent: true, printBackground: true, copies: Math.round(clamp(o.copies, 1, 10, 1)), landscape: !!o.landscape, margins: { marginType: "none" } };
  if(o.deviceName) opt.deviceName = String(o.deviceName);
  const w = Number(o.pageWidthMm), h = Number(o.pageHeightMm);
  if(w > 0 && h > 0) opt.pageSize = { width: Math.round(clamp(w, 30, 300, 80) * 1000), height: Math.round(clamp(h, 30, 1500, 200) * 1000) };   // بالميكرون
  e.sender.print(opt, (success, why) => resolve({ ok: !!success, why: why || "" }));
}));

app.on("second-instance", () => { if(win){ if(win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const okPerm = ["media", "geolocation", "notifications", "clipboard-sanitized-write", "fullscreen"].includes(permission);
    cb(okPerm && ORIGIN && String((details && details.requestingUrl) || "").startsWith(ORIGIN));
  });
  createWindow();
});
app.on("window-all-closed", () => app.quit());
