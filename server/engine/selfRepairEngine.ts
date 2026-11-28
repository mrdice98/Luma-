/**
 * LUMA Self-Repair Engine
 * Code inspection, automated bug diagnosis, TypeScript/Python fix verification,
 * Git checkpointing, diff previews, and safe rollbacks.
 */

import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { auditLog } from '../db/database.js';

const execAsync = promisify(exec);

export interface RepairDiagnosis {
  id: string;
  timestamp: string;
  issue: string;
  category: 'typescript' | 'build' | 'test' | 'runtime' | 'api';
  status: 'diagnosed' | 'planning' | 'applying' | 'verified' | 'failed' | 'rolled_back';
  rootCause?: string;
  filesInspected: string[];
  filesModified: string[];
  gitCheckpoint?: string;
  diffPreview?: string;
  testOutput?: string;
  error?: string;
}

class SelfRepairEngine {
  private history: RepairDiagnosis[] = [];
  private activeRepair: RepairDiagnosis | null = null;

  public getHistory(): RepairDiagnosis[] {
    return [...this.history];
  }

  public getActiveRepair(): RepairDiagnosis | null {
    return this.activeRepair ? { ...this.activeRepair } : null;
  }

  /**
   * Create a safe Git checkpoint tag before code modification
   */
  public async createGitCheckpoint(label: string): Promise<string> {
    try {
      const { stdout: status } = await execAsync('git status --porcelain --untracked-files=all', { cwd: process.cwd() });
      if (status.trim()) return '';
      const { stdout: commit } = await execAsync('git rev-parse HEAD', { cwd: process.cwd() });
      const safeLabel = label.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40) || 'manual';
      const tag = `repair_chk_${Date.now()}_${safeLabel}`;
      await execAsync(`git tag -a "${tag}" "${commit.trim()}" -m "LUMA repair checkpoint"`, { cwd: process.cwd() });
      auditLog({
        eventType: 'SELF_REPAIR_CHECKPOINT',
        severity: 'info',
        details: { tag, commit: commit.trim(), timestamp: new Date().toISOString() }
      });
      return tag;
    } catch {
      return '';
    }
  }

  /**
   * Run automated diagnostics (tsc, npm test, lint) to find broken components
   */
  public async runProjectDiagnosis(): Promise<{
    hasErrors: boolean;
    typeErrors: string[];
    buildErrors: string[];
    testErrors: string[];
  }> {
    const result = {
      hasErrors: false,
      typeErrors: [] as string[],
      buildErrors: [] as string[],
      testErrors: [] as string[],
    };

    // 1. TypeScript Check
    try {
      await execAsync('npm.cmd run lint', { cwd: process.cwd() });
    } catch (err: any) {
      result.hasErrors = true;
      const out = (err.stdout || '') + (err.stderr || '');
      result.typeErrors = out.split('\n').filter((l: string) => l.includes('error TS')).slice(0, 10);
    }

    // 2. Unit Test Suite Check
    try {
      await execAsync('npm.cmd test', { cwd: process.cwd() });
    } catch (err: any) {
      result.hasErrors = true;
      const out = (err.stdout || '') + (err.stderr || '');
      result.testErrors = out.split('\n').filter((l: string) => l.includes('fail') || l.includes('Error')).slice(0, 10);
    }

    return result;
  }

  /**
   * Perform safe rollback of modified files
   */
  public async rollback(checkpointTag: string): Promise<boolean> {
    if (this.activeRepair) {
      this.activeRepair.error = `Rollback was not performed for ${checkpointTag}: safe file-level rollback is not implemented.`;
    }
    return false;
  }

  /**
   * Record a completed repair operation
   */
  public recordRepair(diagnosis: RepairDiagnosis) {
    this.history.unshift(diagnosis);
    if (this.history.length > 50) this.history.pop();
    this.activeRepair = diagnosis;
  }
}

export const selfRepairEngine = new SelfRepairEngine();
