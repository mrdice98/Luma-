/**
 * LUMA Advanced Growing Memory System
 * Categorized persistent memory: User, Project, Agent, Trading.
 * Features confidence scoring, source provenance, search/retrieval,
 * pinning, user approval status, and export.
 */

import { getDatabase } from '../db/database.js';
import { randomUUID } from 'node:crypto';

export type MemoryCategory = 'user' | 'project' | 'agent' | 'trading';

export interface PersistentMemory {
  id: string;
  category: MemoryCategory;
  agentId?: string;
  source: string;
  content: string;
  confidence: number;
  isPinned: boolean;
  isApproved: boolean;
  metadata?: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

class GrowingMemoryEngine {
  /**
   * Search memory across all categories with optional keyword filtering
   */
  public search(query?: string, category?: MemoryCategory): PersistentMemory[] {
    const db = getDatabase();
    let sql = 'SELECT * FROM agent_memory WHERE 1=1';
    const params: any[] = [];

    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }

    if (query && query.trim()) {
      sql += ' AND (content LIKE ? OR title LIKE ?)';
      params.push(`%${query.trim()}%`, `%${query.trim()}%`);
    }

    sql += ' ORDER BY is_pinned DESC, updated_at DESC LIMIT 100';

    try {
      const rows = db.prepare(sql).all(...params) as any[];
      return rows.map((r) => ({
        id: r.id,
        category: (r.category || 'user') as MemoryCategory,
        agentId: r.agent_id || undefined,
        source: r.source || 'user',
        content: r.content,
        confidence: r.confidence ?? 1.0,
        isPinned: Boolean(r.is_pinned),
        isApproved: Boolean(r.is_approved ?? 1),
        metadata: r.metadata_json ? JSON.parse(r.metadata_json) : undefined,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
    } catch {
      return [];
    }
  }

  /**
   * Store or update a persistent memory item
   */
  public saveMemory(item: Omit<PersistentMemory, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): PersistentMemory {
    const db = getDatabase();
    const id = item.id || `mem-${randomUUID()}`;
    const now = new Date().toISOString();

    // Ensure columns exist gracefully
    try {
      db.exec('ALTER TABLE agent_memory ADD COLUMN is_pinned INTEGER DEFAULT 0');
    } catch { /* Column already exists */ }
    try {
      db.exec('ALTER TABLE agent_memory ADD COLUMN is_approved INTEGER DEFAULT 1');
    } catch { /* Column already exists */ }
    try {
      db.exec('ALTER TABLE agent_memory ADD COLUMN metadata_json TEXT');
    } catch { /* Column already exists */ }

    const stmt = db.prepare(`
      INSERT INTO agent_memory (
        id, user_id, agent_id, category, title, content, confidence, status, source,
        is_pinned, is_approved, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        content = excluded.content,
        confidence = excluded.confidence,
        is_pinned = excluded.is_pinned,
        is_approved = excluded.is_approved,
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at
    `);

    stmt.run(
      id,
      'default-user',
      item.agentId || 'all',
      item.category,
      item.content.slice(0, 60),
      item.content,
      item.confidence ?? 1.0,
      'active',
      item.source,
      item.isPinned ? 1 : 0,
      item.isApproved !== false ? 1 : 0,
      item.metadata ? JSON.stringify(item.metadata) : null,
      now,
      now
    );

    return {
      id,
      ...item,
      isPinned: Boolean(item.isPinned),
      isApproved: item.isApproved !== false,
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * Delete a memory item
   */
  public deleteMemory(id: string): boolean {
    const db = getDatabase();
    try {
      db.prepare('DELETE FROM agent_memory WHERE id = ?').run(id);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Toggle pin state for prioritized context retrieval
   */
  public togglePin(id: string): boolean {
    const db = getDatabase();
    try {
      db.prepare('UPDATE agent_memory SET is_pinned = 1 - is_pinned, updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), id);
      return true;
    } catch {
      return false;
    }
  }
}

export const memoryEngine = new GrowingMemoryEngine();
