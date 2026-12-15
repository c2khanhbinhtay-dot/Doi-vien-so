// Ứng dụng Windows "Đội viên số" – bọc giao diện web trong Electron
const { app, BrowserWindow, shell, Menu, protocol, net, Tray, nativeImage } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

// Phục vụ giao diện qua giao thức riêng app:// (ổn định nơi lưu dữ liệu, cho phép fetch phông chữ PDF)
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const ROOT = path.join(__dirname, 'app');

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.setAppUserModelId('vn.edu.thcs1dabac.doivienso'); // cần cho thông báo trên Windows
let tray = null; let quitting = false;
const startHidden = process.argv.includes('--hidden');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 600,
    title: 'Đội viên số – Liên đội THCS 1 Đá Bạc',
    icon: path.join(__dirname, 'app', 'icons', 'icon-512.png'),
    backgroundColor: '#173F70', autoHideMenuBar: true,
    show: !startHidden,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false },
  });
  // Đóng cửa sổ = thu nhỏ xuống khay hệ thống để vẫn nhắc lịch dạy 06:45 / 12:45
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.webContents.session.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'notifications' || perm === 'clipboard-sanitized-write'));
  createTray(win);
  Menu.setApplicationMenu(null);
  win.loadURL('app://doivienso/index.html');
  // Liên kết ngoài mở bằng trình duyệt mặc định
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Lưu file báo cáo: hiện hộp thoại chọn nơi lưu
  win.webContents.session.on('will-download', (_e, item) => { item.setSaveDialogOptions({ title: 'Lưu báo cáo', defaultPath: path.join(app.getPath('documents'), item.getFilename()) }); });
  // F12 mở công cụ kiểm tra, Ctrl+R tải lại
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
    if (input.type === 'keyDown' && input.control && input.key.toLowerCase() === 'r') win.webContents.reload();
  });
}
function createTray(win) {
  if (tray) return;
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'app', 'icons', 'icon-192.png')).resize({ width: 16, height: 16 }));
  tray.setToolTip('Đội viên số – Liên đội THCS 1 Đá Bạc');
  const menu = () => Menu.buildFromTemplate([
    { label: 'Mở Đội viên số', click: () => { win.show(); win.focus(); } },
    { label: 'Khởi động cùng Windows (để nhắc lịch dạy)', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: item => { app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--hidden'] }); tray.setContextMenu(menu()); } },
    { type: 'separator' },
    { label: 'Thoát hẳn', click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu());
  tray.on('click', () => { win.show(); win.focus(); });
}
app.on('before-quit', () => { quitting = true; });
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { w.show(); if (w.isMinimized()) w.restore(); w.focus(); } });
app.whenReady().then(() => {
  protocol.handle('app', req => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
});
app.on('window-all-closed', () => { if (quitting) app.quit(); });
