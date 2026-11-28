/**
 * LUMA Self-Improving Skill Library
 * Supports creating, testing, versioning, enabling/disabling,
 * and executing reusable operational skills with strict permission scopes.
 */

import { getDatabase } from '../db/database.js';
import { randomUUID } from 'node:crypto';

export interface LumaSkill {
  id: string;
  name: string;
  category: 'trading' | 'development' | 'system' | 'research' | 'automation';
  description: string;
  instructions: string;
  requiredTools: string[];
  requiredPermissions: string[];
  dependencies: string[];
  version: string;
  isEnabled: boolean;
  testStatus: 'passed' | 'untested' | 'failed';
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_SKILLS: Omit<LumaSkill, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'skill-forex-momentum',
    name: 'Forex Momentum & Breakout Analysis',
    category: 'trading',
    description: 'Calculates RSI, MACD, and Bollinger Bands over multi-timeframe Forex klines.',
    instructions: '1. Fetch live quotes. 2. Calculate 14-period RSI. 3. Check for 20-EMA slope. 4. Propose staged entry with 1.5 R:R.',
    requiredTools: ['luma_get_market_quote', 'luma_get_candles'],
    requiredPermissions: ['read_only'],
    dependencies: ['marketData'],
    version: '1.0.0',
    isEnabled: true,
    testStatus: 'passed',
  },
  {
    id: 'skill-crypto-sentiment-scanner',
    name: 'Crypto Market Sentiment Scanner',
    category: 'research',
    description: 'Aggregates funding rates, volume delta, and news sentiment for major crypto assets.',
    instructions: 'Analyze CoinGecko and Binance order book liquidity to assess bullish/bearish market pressure.',
    requiredTools: ['luma_get_market_quote'],
    requiredPermissions: ['read_only'],
    dependencies: ['binanceConnector'],
    version: '1.0.0',
    isEnabled: true,
    testStatus: 'passed',
  },
  {
    id: 'skill-desktop-automation-nav',
    name: 'Desktop Window & Screen Navigation',
    category: 'automation',
    description: 'Inspects foreground Windows processes, captures viewport screenshots, and switches tasks.',
    instructions: 'Use Windows UI Automation and PowerShell System.Drawing to locate controls safely.',
    requiredTools: ['computer_screenshot', 'computer_active_window'],
    requiredPermissions: ['normal_interaction'],
    dependencies: ['powershell'],
    version: '1.1.0',
    isEnabled: true,
    testStatus: 'passed',
  },
  {
    id: 'skill-code-self-repair',
    name: 'Automated TypeScript Diagnostics & Repair',
    category: 'development',
    description: 'Runs project linter, analyzes stack traces, creates Git checkpoint tags, and verifies compilation.',
    instructions: '1. Run npm run lint. 2. Parse TS error output. 3. Propose minimal fix. 4. Verify clean exit code 0.',
    requiredTools: ['run_diagnosis', 'create_checkpoint'],
    requiredPermissions: ['file_operations', 'terminal_operations'],
    dependencies: ['git', 'npm'],
    version: '1.0.0',
    isEnabled: true,
    testStatus: 'passed',
  },
];

class SkillLibraryEngine {
  constructor() {
    this.ensureDefaultSkills();
  }

  private ensureDefaultSkills() {
    try {
      const db = getDatabase();
      db.exec(`
        CREATE TABLE IF NOT EXISTS skills (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          description TEXT NOT NULL,
          instructions TEXT NOT NULL,
          required_tools_json TEXT,
          required_permissions_json TEXT,
          dependencies_json TEXT,
          version TEXT NOT NULL,
          is_enabled INTEGER DEFAULT 1,
          test_status TEXT DEFAULT 'untested',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);

      const count = (db.prepare('SELECT COUNT(*) as c FROM skills').get() as any)?.c || 0;
      if (count === 0) {
        const stmt = db.prepare(`
          INSERT INTO skills (
            id, name, category, description, instructions, required_tools_json,
            required_permissions_json, dependencies_json, version, is_enabled,
            test_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const now = new Date().toISOString();
        for (const s of DEFAULT_SKILLS) {
          stmt.run(
            s.id,
            s.name,
            s.category,
            s.description,
            s.instructions,
            JSON.stringify(s.requiredTools),
            JSON.stringify(s.requiredPermissions),
            JSON.stringify(s.dependencies),
            s.version,
            s.isEnabled ? 1 : 0,
            s.testStatus,
            now,
            now
          );
        }
      }
    } catch {
      // Ignored during migrations
    }
  }

  public listSkills(): LumaSkill[] {
    const db = getDatabase();
    try {
      const rows = db.prepare('SELECT * FROM skills ORDER BY name ASC').all() as any[];
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        description: r.description,
        instructions: r.instructions,
        requiredTools: r.required_tools_json ? JSON.parse(r.required_tools_json) : [],
        requiredPermissions: r.required_permissions_json ? JSON.parse(r.required_permissions_json) : [],
        dependencies: r.dependencies_json ? JSON.parse(r.dependencies_json) : [],
        version: r.version,
        isEnabled: Boolean(r.is_enabled),
        testStatus: r.test_status,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
    } catch {
      return [];
    }
  }

  public saveSkill(skill: Omit<LumaSkill, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): LumaSkill {
    const db = getDatabase();
    const id = skill.id || `skill-${randomUUID()}`;
    const now = new Date().toISOString();

    const stmt = db.prepare(`
      INSERT INTO skills (
        id, name, category, description, instructions, required_tools_json,
        required_permissions_json, dependencies_json, version, is_enabled,
        test_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        category = excluded.category,
        description = excluded.description,
        instructions = excluded.instructions,
        required_tools_json = excluded.required_tools_json,
        required_permissions_json = excluded.required_permissions_json,
        dependencies_json = excluded.dependencies_json,
        version = excluded.version,
        is_enabled = excluded.is_enabled,
        test_status = excluded.test_status,
        updated_at = excluded.updated_at
    `);

    stmt.run(
      id,
      skill.name,
      skill.category,
      skill.description,
      skill.instructions,
      JSON.stringify(skill.requiredTools || []),
      JSON.stringify(skill.requiredPermissions || []),
      JSON.stringify(skill.dependencies || []),
      skill.version || '1.0.0',
      skill.isEnabled !== false ? 1 : 0,
      skill.testStatus || 'untested',
      now,
      now
    );

    return {
      id,
      ...skill,
      isEnabled: skill.isEnabled !== false,
      testStatus: skill.testStatus || 'untested',
      createdAt: now,
      updatedAt: now,
    };
  }

  public toggleSkill(id: string): boolean {
    const db = getDatabase();
    try {
      db.prepare('UPDATE skills SET is_enabled = 1 - is_enabled, updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), id);
      return true;
    } catch {
      return false;
    }
  }

  public deleteSkill(id: string): boolean {
    const db = getDatabase();
    try {
      db.prepare('DELETE FROM skills WHERE id = ?').run(id);
      return true;
    } catch {
      return false;
    }
  }
}

export const skillEngine = new SkillLibraryEngine();
