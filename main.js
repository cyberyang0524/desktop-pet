const { app, BrowserWindow, ipcMain, Menu, screen } = require('electron');

let mainWindow;

function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { x, y, width, height } = primaryDisplay.bounds;

  mainWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  mainWindow.loadFile('index.html');
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('set-ignore-mouse-events', (event, { ignore, forward }) => {
  if (!mainWindow) return;
  mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: Boolean(forward) });
});

ipcMain.handle('set-always-on-top', (event, { enabled }) => {
  if (!mainWindow) return;
  mainWindow.setAlwaysOnTop(Boolean(enabled), 'screen-saver');
});

ipcMain.handle('show-context-menu', (event, { x, y, state }) => {
  if (!mainWindow) return;

  const template = [
    {
      label: state?.roamEnabled ? '暂停漫步' : '开始漫步',
      click: () => mainWindow.webContents.send('menu-action', 'toggle-roam')
    },
    {
      label: '对话',
      click: () => mainWindow.webContents.send('menu-action', 'speak')
    },
    {
      label: '聊天',
      click: () => mainWindow.webContents.send('menu-action', 'chat')
    },
    {
      label: '休息',
      click: () => mainWindow.webContents.send('menu-action', 'rest')
    },
    {
      label: '摇尾巴',
      click: () => mainWindow.webContents.send('menu-action', 'wag')
    },
    {
      label: '跳跃',
      click: () => mainWindow.webContents.send('menu-action', 'jump')
    },
    {
      label: '摸头',
      click: () => mainWindow.webContents.send('menu-action', 'pet-head')
    },
    {
      label: '喂食',
      click: () => mainWindow.webContents.send('menu-action', 'feed')
    },
    {
      label: '握手',
      click: () => mainWindow.webContents.send('menu-action', 'shake')
    },
    {
      label: '打滚',
      click: () => mainWindow.webContents.send('menu-action', 'roll')
    },
    {
      label: state?.controlBarVisible ? '隐藏控制栏' : '显示控制栏',
      click: () => mainWindow.webContents.send('menu-action', 'toggle-control-bar')
    },
    {
      label: state?.alwaysOnTop ? '取消置顶' : '置顶显示',
      click: () => mainWindow.webContents.send('menu-action', 'toggle-always-on-top')
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => app.quit()
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  menu.popup({ window: mainWindow, x: Math.round(x), y: Math.round(y) });
});

ipcMain.handle('quit-app', () => {
  app.quit();
});
