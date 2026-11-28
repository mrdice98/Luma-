import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';

interface AntigravityExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AntigravityExportModal: React.FC<AntigravityExportModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [downloading, setDownloading] = useState(false);

  if (!isOpen) return null;

  const handleDownload = () => {
    setDownloading(true);
    const link = document.createElement('a');
    link.href = '/api/export/project-zip';
    link.download = 'luma-trading-agent.zip';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => setDownloading(false), 2000);
  };

  const copyCommand = (cmd: string) => {
    void navigator.clipboard.writeText(cmd);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/12 bg-[#12141A] p-6 shadow-2xl text-left">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/8 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF0055] to-[#FF5A1F] text-white shadow-lg shadow-[#FF0055]/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Export to Antigravity Desktop
              </h2>
              <p className="text-xs text-gray-400">
                Fix connection issues & import your complete LUMA project into Antigravity
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-white transition-colors"
            aria-label="Close export dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Diagnostic Alert: Why does it tell you to install again? */}
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div className="space-y-1.5 text-xs">
              <h3 className="font-bold text-amber-200">
                Why does AI Studio say "Install Antigravity" even though you installed it?
              </h3>
              <p className="text-amber-100/80 leading-relaxed">
                When you click "Open in Antigravity", the browser attempts to trigger a deep link (
                <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-amber-200">
                  antigravity://
                </code>
                ). This message appears if:
              </p>
              <ul className="list-disc pl-4 space-y-1 text-amber-100/70">
                <li>
                  <strong>The app hasn't been opened yet:</strong> Your operating system only
                  registers the protocol after you launch the Antigravity desktop app once manually.
                </li>
                <li>
                  <strong>Browser protocol prompt was dismissed:</strong> Chrome/Edge shows a popup
                  asking <em>"Open Antigravity?"</em>. If blocked, the browser ignores the request.
                </li>
                <li>
                  <strong>Account sign-in:</strong> You must sign in to the Antigravity desktop app
                  with the same Google account.
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Primary Solution: 1-Click Direct Download */}
        <div className="mt-5 rounded-xl border border-white/10 bg-[#181B22] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-[#FF5A1F]" />
                <span>Direct Project Package (.zip)</span>
                <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                  Guaranteed to work
                </span>
              </h3>
              <p className="mt-1 text-xs text-gray-400">
                Contains your complete source code, agents, connectors, database schema, and
                configs without heavy dependencies.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF0055] to-[#FF5A1F] px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-[#FF0055]/25 hover:brightness-110 active:scale-95 disabled:opacity-50 transition-all cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>{downloading ? 'Preparing Archive...' : 'Download Project ZIP'}</span>
            </button>
          </div>
        </div>

        {/* Step-by-Step Instructions */}
        <div className="mt-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-gray-400">
            How to open in Antigravity in 3 steps
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            {/* Step 1 */}
            <div className="rounded-xl border border-white/8 bg-[#181B22] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FF5A1F]/20 text-xs font-bold text-[#FF5A1F]">
                  1
                </span>
                <span className="text-[10px] text-gray-500">Unzip</span>
              </div>
              <p className="font-semibold text-white">Extract the ZIP file</p>
              <p className="text-gray-400 text-[11px] leading-relaxed">
                Download the project package above and extract it into any folder on your computer
                (e.g.{' '}
                <code className="text-gray-300 font-mono">C:\Projects\Luma</code> or{' '}
                <code className="text-gray-300 font-mono">~/Projects/Luma</code>).
              </p>
            </div>

            {/* Step 2 */}
            <div className="rounded-xl border border-white/8 bg-[#181B22] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FF5A1F]/20 text-xs font-bold text-[#FF5A1F]">
                  2
                </span>
                <span className="text-[10px] text-gray-500">Antigravity</span>
              </div>
              <p className="font-semibold text-white">Open in Antigravity</p>
              <p className="text-gray-400 text-[11px] leading-relaxed">
                Launch the Antigravity desktop app on your PC, click{' '}
                <strong className="text-white">File → Open Folder...</strong>, and select your
                unzipped project folder.
              </p>
            </div>

            {/* Step 3 */}
            <div className="rounded-xl border border-white/8 bg-[#181B22] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FF5A1F]/20 text-xs font-bold text-[#FF5A1F]">
                  3
                </span>
                <span className="text-[10px] text-gray-500">Run</span>
              </div>
              <p className="font-semibold text-white">Install & Run</p>
              <p className="text-gray-400 text-[11px] leading-relaxed">
                Open Antigravity's integrated terminal and run:
              </p>
              <div className="flex items-center justify-between rounded bg-black/60 px-2 py-1 font-mono text-[10px] text-emerald-400">
                <span>npm i && npm run dev</span>
                <button
                  type="button"
                  onClick={() => copyCommand('npm install && npm run dev')}
                  className="text-gray-400 hover:text-white"
                  title="Copy command"
                >
                  {copiedCmd ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* How to fix the browser deep link if you prefer 1-click launch */}
        <div className="mt-5 rounded-xl border border-white/8 bg-[#181B22] p-4 text-xs space-y-2">
          <h4 className="font-bold text-white flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span>To make the browser "Open in Antigravity" button work directly:</span>
          </h4>
          <ol className="list-decimal pl-5 space-y-1 text-gray-300 leading-relaxed text-[11px]">
            <li>
              Open the <strong>Antigravity desktop app</strong> from your Windows Start Menu or Mac
              Applications folder.
            </li>
            <li>
              Sign in to Antigravity with your Google account.
            </li>
            <li>
              Leave Antigravity running in the background.
            </li>
            <li>
              Back in AI Studio, click <strong>"Open in Antigravity"</strong>. In the browser popup
              that appears at the top, check <em>"Always allow"</em> and click{' '}
              <strong>"Open Antigravity"</strong>.
            </li>
          </ol>
        </div>

        {/* Footer */}
        <div className="mt-6 flex justify-end gap-2 border-t border-white/8 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold text-gray-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF5A1F] px-4 py-2 text-xs font-bold text-white hover:bg-[#FF703D] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Project ZIP</span>
          </button>
        </div>
      </div>
    </div>
  );
};
