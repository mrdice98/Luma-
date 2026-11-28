import React, { useState } from 'react';
import { Download, Menu, Sparkles } from 'lucide-react';
import { AntigravityExportModal } from './AntigravityExportModal';

interface TopBarProps {
  onOpenMobileNav: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onOpenMobileNav }) => {
  const [exportModalOpen, setExportModalOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-black/10 bg-white/60 backdrop-blur-md px-4 lg:px-6">
        {/* Left: Mobile Menu + Market Session Status */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-black/12 bg-white/80 text-[#0D0303] hover:bg-white"
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Market Session Status */}
          <div className="hidden xl:flex items-center gap-2 text-xs text-[#475569] whitespace-nowrap">
            <span>Session</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#0D0303] font-semibold">London / NY Overlap · Crypto 24/7</span>
          </div>
        </div>

        {/* Right: Export to Antigravity */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 bg-white/80 px-3 py-1.5 text-xs font-bold text-[#0D0303] shadow-xs hover:border-[#FF0055]/50 hover:bg-[#FF0055] hover:text-white transition-all cursor-pointer"
            title="Export project to Antigravity desktop"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#FF0055] group-hover:text-white" />
            <span>Export to Antigravity</span>
          </button>
        </div>
      </header>

      <AntigravityExportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
      />
    </>
  );
};

