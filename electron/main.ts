import { app, BrowserWindow, ipcMain, shell, Menu } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { type ChildProcess, fork } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;

const PORT = process.env.PORT || '3000';
const SERVER_URL = `http://localhost:${PORT}`;

function startBackend() {
  const isDev = !app.isPackaged;
  const userDataDir = app.getPath('userData');
  const lumaDataDir = path.join(userDataDir, 'data');

  if (!fs.existsSync(lumaDataDir)) {
    fs.mkdirSync(lumaDataDir, { recursive: true });
  }

  process.env.LUMA_DATA_DIR = lumaDataDir;
  process.env.LUMA_DB_PATH = path.join(lumaDataDir, 'luma_connect.db');
  process.env.PORT = PORT;
  process.env.NODE_ENV = isDev ? 'development' : 'production';

  const serverScript = isDev
    ? path.resolve(__dirname, '../server.ts')
    : path.resolve(__dirname, '../dist/server.js');

  const execArgv = isDev ? ['--loader', 'tsx'] : [];

  backendProcess = fork(serverScript, [], {
    env: {
      ...process.env,
      LUMA_DESKTOP: '1',
      LUMA_ALLOW_LOCAL_MCP: '1',
    },
    execArgv,
    silent: true,
  });

  backendProcess.stdout?.on('data', (data) => {
    console.log(`[LUMA Server]: ${data}`);
  });

  backendProcess.stderr?.on('data', (data) => {
    console.error(`[LUMA Server ERR]: ${data}`);
  });

  backendProcess.on('exit', (code) => {
    console.log(`[LUMA Server] exited with code ${code}`);
  });
}

async function waitForServer(url: string, maxRetries = 30, delayMs = 500): Promise<boolean> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await fetch(`${url}/api/platform/providers`);
      if (res.ok) return true;
    } catch {
      // server still starting
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return false;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 720,
    title: 'LUMA — Autonomous AI Trading Agent',
    backgroundColor: '#0D0303',
    icon: path.join(__dirname, '../public/assets/app-icons/tradingview.jpg'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
    show: false,
  });

  Menu.setApplicationMenu(null);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL(SERVER_URL);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers
ipcMain.handle('app:get-paths', () => {
  return {
    userData: app.getPath('userData'),
    appData: app.getPath('appData'),
    logs: app.getPath('logs'),
  };
});

ipcMain.handle('app:get-version', () => {
  return app.getVersion();
});

ipcMain.handle('app:toggle-start-on-login', (_event, openAtLogin: boolean) => {
  app.setLoginItemSettings({
    openAtLogin,
    path: app.getPath('exe'),
  });
  return app.getLoginItemSettings().openAtLogin;
});

ipcMain.handle('app:get-login-item-settings', () => {
  return app.getLoginItemSettings();
});

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    startBackend();
    const isUp = await waitForServer(SERVER_URL);
    if (!isUp) {
      console.warn('Backend server took longer than expected to report ready, opening window now...');
    }
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('will-quit', () => {
    if (backendProcess) {
      backendProcess.kill();
      backendProcess = null;
    }
  });
}
