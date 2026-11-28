import React, { useState, useEffect } from 'react';
import { Brain, Pin, Trash2, Search, Plus, Filter, Tag, Check, Shield } from 'lucide-react';

export const MemoryCenterPage: React.FC = () => {
  const [memories, setMemories] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState('user');
  const [loading, setLoading] = useState(false);

  const fetchMemories = async () => {
    try {
      const url = new URL('/api/platform/memory', window.location.origin);
      if (query.trim()) url.searchParams.set('q', query.trim());
      if (category !== 'all') url.searchParams.set('category', category);
      const res = await fetch(url.toString());
      if (res.ok) {
        const data = await res.json();
        setMemories(data.memories || []);
      }
    } catch {
      // Fallback
    }
  };

  useEffect(() => {
    fetchMemories();
  }, [category]);

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setLoading(true);
    try {
      await fetch('/api/platform/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: newCategory,
          content: newContent.trim(),
          source: 'user_ui',
          confidence: 1.0,
          isPinned: false,
          isApproved: true,
        }),
      });
      setNewContent('');
      fetchMemories();
    } finally {
      setLoading(false);
    }
  };

  const handleTogglePin = async (id: string) => {
    await fetch(`/api/platform/memory/${id}/pin`, { method: 'POST' });
    fetchMemories();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this memory item permanently?')) return;
    await fetch(`/api/platform/memory/${id}`, { method: 'DELETE' });
    fetchMemories();
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-purple-500/10 via-pink-500/5 to-transparent p-6 border border-purple-500/20 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-600 text-white shadow-lg shadow-purple-500/20">
            <Brain className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0D0303]">Growing Memory Center</h1>
            <p className="text-sm text-neutral-500">
              Categorized persistent memory (User, Project, Agent, Trading) surviving application restarts.
            </p>
          </div>
        </div>
      </div>

      {/* Add Memory Form */}
      <form onSubmit={handleAddMemory} className="rounded-2xl bg-white p-5 border border-black/10 shadow-sm space-y-3">
        <span className="text-xs font-semibold text-neutral-800 flex items-center gap-2">
          <Plus className="h-4 w-4 text-purple-600" /> Store New Persistent Memory
        </span>
        <div className="flex flex-col sm:flex-row gap-3">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className="rounded-xl border border-neutral-200 px-3 py-2 text-xs bg-neutral-50 font-medium"
          >
            <option value="user">User Preferences</option>
            <option value="project">Project Decisions</option>
            <option value="agent">Agent Learnings</option>
            <option value="trading">Trading Rules</option>
          </select>
          <input
            type="text"
            placeholder="e.g. User prefers conservative 1% risk per trade with 1:2 R:R"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            className="flex-1 rounded-xl border border-neutral-200 px-4 py-2 text-xs focus:ring-2 focus:ring-purple-500/20"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold transition-colors"
          >
            Save Memory
          </button>
        </div>
      </form>

      {/* Memory List with Search and Filter */}
      <div className="rounded-2xl bg-white p-6 border border-black/10 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row gap-3 items-center justify-between border-b border-neutral-100 pb-4">
          <div className="flex items-center gap-2 w-full sm:w-80">
            <Search className="h-4 w-4 text-neutral-400" />
            <input
              type="text"
              placeholder="Search memories..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchMemories()}
              className="w-full text-xs border-none focus:outline-none"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto w-full sm:w-auto">
            {['all', 'user', 'project', 'agent', 'trading'].map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                  category === c ? 'bg-purple-600 text-white' : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {memories.length === 0 ? (
            <p className="col-span-full py-8 text-center text-xs text-neutral-400">No memory records found.</p>
          ) : (
            memories.map((m) => (
              <div
                key={m.id}
                className={`p-4 rounded-xl border transition-all ${
                  m.isPinned ? 'border-purple-300 bg-purple-50/30' : 'border-neutral-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-neutral-100 text-neutral-600">
                    {m.category}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleTogglePin(m.id)}
                      className={`p-1.5 rounded hover:bg-neutral-100 ${m.isPinned ? 'text-purple-600' : 'text-neutral-400'}`}
                      title={m.isPinned ? 'Unpin' : 'Pin to top'}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(m.id)}
                      className="p-1.5 rounded hover:bg-neutral-100 text-neutral-400 hover:text-rose-500"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-neutral-800 font-medium leading-relaxed">{m.content}</p>
                <div className="mt-3 flex items-center justify-between text-[10px] text-neutral-400">
                  <span>Source: {m.source}</span>
                  <span>{new Date(m.updatedAt).toLocaleDateString()}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
