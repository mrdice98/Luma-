import React, { useState, useEffect } from 'react';
import { Sparkles, ToggleLeft, ToggleRight, Trash2, Shield, Wrench, Terminal, BookOpen } from 'lucide-react';

export const SkillLibraryPage: React.FC = () => {
  const [skills, setSkills] = useState<any[]>([]);

  const fetchSkills = async () => {
    try {
      const res = await fetch('/api/platform/skills');
      if (res.ok) {
        const data = await res.json();
        setSkills(data.skills || []);
      }
    } catch {
      // Fallback
    }
  };

  useEffect(() => {
    fetchSkills();
  }, []);

  const handleToggle = async (id: string) => {
    await fetch(`/api/platform/skills/${id}/toggle`, { method: 'POST' });
    fetchSkills();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Uninstall this skill?')) return;
    await fetch(`/api/platform/skills/${id}`, { method: 'DELETE' });
    fetchSkills();
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-yellow-500/5 to-transparent p-6 border border-amber-500/20 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500 text-white shadow-lg shadow-amber-500/20">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0D0303]">Self-Improving Skill Library</h1>
            <p className="text-sm text-neutral-500">
              Reusable autonomous capabilities with explicit sandboxing and permission requirements.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {skills.map((s) => (
          <div key={s.id} className="rounded-2xl bg-white p-5 border border-black/10 shadow-sm space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                  {s.category} • v{s.version}
                </span>
                <h3 className="text-sm font-bold text-neutral-900 mt-1">{s.name}</h3>
              </div>
              <button
                onClick={() => handleToggle(s.id)}
                className="text-neutral-500 hover:text-neutral-800 transition-colors"
                title={s.isEnabled ? 'Disable' : 'Enable'}
              >
                {s.isEnabled ? <ToggleRight className="h-6 w-6 text-emerald-600" /> : <ToggleLeft className="h-6 w-6 text-neutral-300" />}
              </button>
            </div>

            <p className="text-xs text-neutral-600 leading-relaxed">{s.description}</p>

            <div className="pt-2 border-t border-neutral-100 flex flex-wrap gap-2 text-[10px]">
              {s.requiredPermissions?.map((p: string) => (
                <span key={p} className="flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-100 text-neutral-600">
                  <Shield className="h-3 w-3 text-neutral-500" /> {p}
                </span>
              ))}
              <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                Status: {s.testStatus}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
