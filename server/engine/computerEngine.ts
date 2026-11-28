/**
 * LUMA Computer Use Engine
 * Desktop Automation & Windows Environment Agent
 * 
 * Supports:
 * - Windows UI / Process inspection
 * - PowerShell execution with safety boundaries
 * - Screen capture (PowerShell .NET System.Drawing fallback & screenshot tools)
 * - Mouse and keyboard simulation (via user32.dll SendInput / powershell script)
 * - Safe file inspection and directory management
 * - Strict 5-tier permission model and instant Emergency Stop
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { auditLog } from '../db/database.js';

const execFileAsync = promisify(execFile);

function runPowerShell(script: string, timeout = 30000) {
  return execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    timeout,
    cwd: process.cwd(),
    maxBuffer: 1024 * 1024,
  });
}

function encodePowerShellString(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64');
}

export type ComputerPermissionLevel = 'read_only' | 'normal_interaction' | 'file_operations' | 'terminal_operations' | 'sensitive_operations';

export interface ComputerTaskState {
  id: string;
  name: string;
  status: 'idle' | 'running' | 'paused' | 'stopped' | 'failed' | 'completed';
  currentApp: string;
  currentAction: string;
  lastScreenshotPath?: string;
  activityFeed: Array<{
    timestamp: string;
    level: 'info' | 'warn' | 'error';
    action: string;
    detail: string;
  }>;
  permissions: {
    readOnly: boolean;
    normalInteraction: boolean;
    fileOperations: boolean;
    terminalOperations: boolean;
    sensitiveOperations: boolean;
  };
  emergencyStopped: boolean;
}

class ComputerUseEngine {
  private state: ComputerTaskState = {
    id: 'default',
    name: 'Windows Desktop Controller',
    status: 'idle',
    currentApp: 'Desktop',
    currentAction: 'Idle',
    activityFeed: [],
    permissions: {
      readOnly: true,
      normalInteraction: true,
      fileOperations: true,
      terminalOperations: true,
      sensitiveOperations: false, // Requires explicit user approval
    },
    emergencyStopped: false,
  };

  private screenshotDir: string;

  constructor() {
    this.screenshotDir = path.resolve(process.cwd(), '.luma-data', 'screenshots');
    if (!fs.existsSync(this.screenshotDir)) {
      try {
        fs.mkdirSync(this.screenshotDir, { recursive: true });
      } catch {
        // Ignored
      }
    }
  }

  public getState(): ComputerTaskState {
    return { ...this.state };
  }

  public updatePermissions(perms: Partial<ComputerTaskState['permissions']>) {
    this.state.permissions = { ...this.state.permissions, ...perms };
    this.logActivity('info', 'Permissions Updated', JSON.stringify(this.state.permissions));
  }

  public triggerEmergencyStop(): void {
    this.state.emergencyStopped = true;
    this.state.status = 'stopped';
    this.state.currentAction = 'EMERGENCY STOPPED';
    this.logActivity('error', 'EMERGENCY STOP', 'Immediate halt of all desktop operations requested by user.');
    auditLog({
      eventType: 'COMPUTER_USE_EMERGENCY_STOP',
      severity: 'critical',
      details: { timestamp: new Date().toISOString() }
    });
  }

  public resumeOperations(): void {
    this.state.emergencyStopped = false;
    this.state.status = 'idle';
    this.state.currentAction = 'Resumed';
    this.logActivity('info', 'Resume', 'Emergency stop cleared by user.');
  }

  private checkHalt(): void {
    if (this.state.emergencyStopped) {
      throw new Error('Computer use is currently halted by Emergency Stop.');
    }
  }

  private checkPermission(permission: keyof ComputerTaskState['permissions']): void {
    if (!this.state.permissions[permission]) {
      throw new Error(`Computer permission "${permission}" is disabled.`);
    }
  }

  public getScreenshotFile(filename: string): string | null {
    if (!/^[a-zA-Z0-9_-]+\.jpg$/i.test(filename)) return null;
    const candidate = path.resolve(this.screenshotDir, filename);
    if (path.dirname(candidate) !== this.screenshotDir || !fs.existsSync(candidate)) return null;
    return candidate;
  }

  public logActivity(level: 'info' | 'warn' | 'error', action: string, detail: string) {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      action,
      detail,
    };
    this.state.activityFeed.unshift(entry);
    if (this.state.activityFeed.length > 100) {
      this.state.activityFeed.pop();
    }
  }

  /**
   * Take desktop screenshot using native Windows PowerShell System.Drawing
   */
  public async takeScreenshot(): Promise<string> {
    this.checkHalt();
    this.checkPermission('readOnly');
    const filename = `screen_${Date.now()}.jpg`;
    const outputPath = path.join(this.screenshotDir, filename);

    const encodedPath = encodePowerShellString(outputPath);
    const script = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$outputPath = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedPath}'))
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bitmap = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bitmap.Save($outputPath, [System.Drawing.Imaging.ImageFormat]::Jpeg)
$graphics.Dispose()
$bitmap.Dispose()
`;

    try {
      await runPowerShell(script);
      if (fs.existsSync(outputPath)) {
        this.state.lastScreenshotPath = `/api/platform/computer/screenshot/${filename}`;
        this.logActivity('info', 'Take Screenshot', `Captured desktop to ${filename}`);
        return this.state.lastScreenshotPath;
      }
      throw new Error('Screenshot file not created');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Screenshot failed.';
      this.logActivity('error', 'Screenshot Failed', message);
      throw new Error(`Could not capture desktop screenshot: ${message}`);
    }
  }

  /**
   * Get active application and window title
   */
  public async getActiveWindow(): Promise<{ app: string; title: string; error?: string }> {
    this.checkHalt();
    this.checkPermission('readOnly');
    const script = `
$sig = @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
'@
Add-Type -MemberDefinition $sig -Name Win32Utils -Namespace Win32 -PassThru | Out-Null
$hwnd = [Win32.Win32Utils]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 256
[Win32.Win32Utils]::GetWindowText($hwnd, $sb, 256) | Out-Null
$procId = 0
[Win32.Win32Utils]::GetWindowThreadProcessId($hwnd, [ref]$procId) | Out-Null
$p = Get-Process -Id $procId -ErrorAction SilentlyContinue
[PSCustomObject]@{
  ProcessName = if ($p) { $p.ProcessName } else { "Unknown" }
  WindowTitle = $sb.ToString()
} | ConvertTo-Json -Compress
`;
    try {
      const { stdout } = await runPowerShell(script);
      const parsed = JSON.parse(stdout.trim());
      const result = { app: parsed.ProcessName || 'Desktop', title: parsed.WindowTitle || '' };
      this.state.currentApp = result.app;
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Window inspection failed.';
      this.logActivity('error', 'Window Inspection Failed', message);
      return { app: 'Unknown', title: '', error: message };
    }
  }

  /**
   * Run approved PowerShell command with safety boundaries
   */
  public async executePowerShell(command: string): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    this.checkHalt();
    this.checkPermission('terminalOperations');
    this.logActivity('warn', 'Host PowerShell Blocked', 'No supported Windows execution sandbox is configured.');
    throw new Error('Host PowerShell is disabled until a Windows-native sandbox is available. The approved CLI runner fails closed when Docker isolation is unavailable.');
  }

  /**
   * Launch application or file
   */
  public async launchApp(appNameOrPath: string): Promise<boolean> {
    this.checkHalt();
    this.checkPermission('normalInteraction');
    this.logActivity('info', 'Launch Application', appNameOrPath);
    try {
      const encodedApp = encodePowerShellString(appNameOrPath);
      await runPowerShell(
        `$app = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedApp}')); Start-Process -FilePath $app`
      );
      return true;
    } catch (err: any) {
      this.logActivity('warn', 'Launch Failed', err.message);
      return false;
    }
  }

  /**
   * Click mouse at coordinate or type text
   */
  public async mouseClick(x: number, y: number): Promise<boolean> {
    this.checkHalt();
    this.checkPermission('normalInteraction');
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error('Mouse coordinates must be finite numbers.');
    }
    const script = `
$sig = @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
[DllImport("user32.dll")] public static extern void mouse_event(int dwFlags, int dx, int dy, int dwData, int dwExtraInfo);
'@
Add-Type -MemberDefinition $sig -Name MouseCtrl -Namespace Win32 -PassThru | Out-Null
[Win32.MouseCtrl]::SetCursorPos(${Math.round(x)}, ${Math.round(y)}) | Out-Null
[Win32.MouseCtrl]::mouse_event(0x02, 0, 0, 0, 0) # Left down
[Win32.MouseCtrl]::mouse_event(0x04, 0, 0, 0, 0) # Left up
`;
    this.logActivity('info', 'Mouse Click', `Click at (${x}, ${y})`);
    try {
      await runPowerShell(script);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Type text via Windows SendKeys
   */
  public async typeText(text: string): Promise<boolean> {
    this.checkHalt();
    this.checkPermission('normalInteraction');
    const encodedText = encodePowerShellString(text);
    const script = `
Add-Type -AssemblyName System.Windows.Forms
$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedText}'))
[System.Windows.Forms.SendKeys]::SendWait($text)
`;
    this.logActivity('info', 'Type Text', `Text length: ${text.length}`);
    try {
      await runPowerShell(script);
      return true;
    } catch {
      return false;
    }
  }
}

export const computerEngine = new ComputerUseEngine();
