# Desktop Application Packaging & Build — LUMA

LUMA includes a complete Electron desktop application shell that runs on Windows 10/11, macOS, and Linux.

---

## 1. Desktop Shell Architecture

- **Main Process** (`electron/main.ts`):
  - Automatically manages lifecycle of the Express backend service.
  - Enforces single-instance application locking (`app.requestSingleInstanceLock()`).
  - Sets up isolated user configuration and database directories in the OS application data path (`LUMA_DATA_DIR`).
  - Configures secure native browser window settings (`contextIsolation: true`, `nodeIntegration: false`).
- **Preload Bridge** (`electron/preload.cjs`):
  - Exposes a secure, typed IPC bridge to the frontend via `window.electronAPI`.
  - Provides native system information (app version, platform, architecture) without giving renderer scripts direct Node.js access.

---

## 2. Running the Desktop App in Development

To start the Electron client alongside Vite and the Express server:

```bash
npm run electron:dev
```

This compiles the Electron TypeScript scripts, boots the backend, and opens the native LUMA window pointing to `http://localhost:3000`.

---

## 3. Building the Production Desktop Installer

### Step 1: Compile Web Assets
```bash
npm run build
```

### Step 2: Compile Electron Main Process
```bash
npx tsc -p electron/tsconfig.json
```

### Step 3: Package with Electron Builder / Packager
To produce a standalone Windows `.exe` installer or portable executable:
```bash
npx electron-builder --win
```
The resulting installer is saved in the `dist_electron/` directory.

---

## 4. Platform Data Isolation

In the packaged desktop application, user databases, logs, and cryptographic keys are isolated from temporary files:
- **Windows**: `%APPDATA%\LUMA\data\luma_connect.db`
- **macOS**: `~/Library/Application Support/LUMA/data/luma_connect.db`
- **Linux**: `~/.config/LUMA/data/luma_connect.db`
