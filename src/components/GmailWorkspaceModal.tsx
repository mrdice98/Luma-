import React, { useEffect, useState } from 'react';
import { CheckCircle2, LogOut, Mail, RefreshCw, Send, ShieldAlert, X } from 'lucide-react';
import {
  getCurrentGmailUser,
  getGmailAccessToken,
  initGmailAuth,
  listRecentGmailMessages,
  sendGmailMessage,
  signInWithGoogleForGmail,
  signOutGmail,
  type GmailMessageSummary,
} from '../lib/gmailAuth';
import { useLuma } from '../context/LumaContext';

interface GmailWorkspaceModalProps {
  open: boolean;
  onClose: () => void;
}

export const GmailWorkspaceModal: React.FC<GmailWorkspaceModalProps> = ({ open, onClose }) => {
  const { updateIntegration, updateMcpPlugin, addLog } = useLuma();

  const [needsAuth, setNeedsAuth] = useState(!getGmailAccessToken());
  const [userEmail, setUserEmail] = useState<string | null>(
    getCurrentGmailUser()?.email ?? null
  );
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [emails, setEmails] = useState<GmailMessageSummary[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Compose & confirmation state
  const [toInput, setToInput] = useState('');
  const [subjectInput, setSubjectInput] = useState('LUMA Market & Signal Digest');
  const [bodyInput, setBodyInput] = useState(
    'Hello,\n\nHere is your latest LUMA Paper Sandbox market brief.\n\nRegards,\nLUMA Command'
  );
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    const unsub = initGmailAuth(
      (user) => {
        setNeedsAuth(false);
        setUserEmail(user.email);
      },
      () => {
        setNeedsAuth(true);
        setUserEmail(null);
      }
    );
    return () => unsub();
  }, []);

  const handleLoadMessages = async () => {
    setLoadingMessages(true);
    setErrorMsg(null);
    try {
      const items = await listRecentGmailMessages(6);
      setEmails(items);
      updateIntegration('gmail', {
        status: 'connected',
        lastSync: 'Gmail Connected',
      });
      updateMcpPlugin('mcp-gmail-workspace', { status: 'connected' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not fetch Gmail inbox.');
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsLoggingIn(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await signInWithGoogleForGmail();
      if (res) {
        setNeedsAuth(false);
        setUserEmail(res.user.email);
        updateIntegration('gmail', {
          status: 'connected',
          lastSync: `Signed in (${res.user.email ?? 'Google'})`,
        });
        updateMcpPlugin('mcp-gmail-workspace', { status: 'connected' });
        addLog({
          actor: 'Gmail',
          category: 'mcp',
          severity: 'info',
          message: `Connected Gmail (${res.user.email ?? 'Google account'})`,
          details: 'Authorized Gmail read & send access via Google Sign-In.',
        });
        await handleLoadMessages();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await signOutGmail();
    setNeedsAuth(true);
    setUserEmail(null);
    setEmails([]);
    updateIntegration('gmail', { status: 'disconnected', lastSync: undefined });
    updateMcpPlugin('mcp-gmail-workspace', { status: 'available' });
  };

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!toInput.trim() || !subjectInput.trim()) return;
    setConfirmSendOpen(true);
  };

  const handleConfirmedSend = async () => {
    setIsSending(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await sendGmailMessage({
        to: toInput.trim(),
        subject: subjectInput.trim(),
        body: bodyInput,
      });
      setStatusMsg(`Email sent to ${toInput.trim()} via Gmail.`);
      addLog({
        actor: 'Gmail',
        category: 'mcp',
        severity: 'info',
        message: `Sent Gmail alert to ${toInput.trim()}`,
        details: `Subject: ${subjectInput.trim()}`,
      });
      setConfirmSendOpen(false);
      setToInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send email.');
      setConfirmSendOpen(false);
    } finally {
      setIsSending(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#12141A] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#171A21] text-[#FF5A1F]">
              <Mail className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-white">Gmail Direct Connect</h3>
              <p className="text-[11px] text-gray-400">
                {userEmail ? `Connected as ${userEmail}` : 'Google Workspace Sign-In'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white"
            aria-label="Close Gmail modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {needsAuth ? (
          <div className="rounded-xl border border-white/10 bg-[#171A21] p-6 text-center space-y-4">
            <p className="text-xs leading-relaxed text-gray-300">
              Sign in with your Google account to let LUMA read recent market emails and dispatch trade alert summaries with your explicit confirmation.
            </p>
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isLoggingIn}
                className="inline-flex items-center gap-3 rounded-lg border border-black/15 bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f] shadow hover:bg-gray-100 disabled:opacity-60 transition-colors"
              >
                <svg className="h-5 w-5" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{isLoggingIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Connected Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs">
              <span className="font-medium text-emerald-200">
                Gmail active for {userEmail ?? 'Google Account'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadMessages}
                  disabled={loadingMessages}
                  className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#12141A] px-2.5 py-1.5 text-[11px] font-medium text-white hover:border-white/30"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingMessages ? 'animate-spin' : ''}`} />
                  <span>Refresh Inbox</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#12141A] px-2.5 py-1.5 text-[11px] font-medium text-gray-300 hover:text-rose-300"
                >
                  <LogOut className="h-3 w-3" />
                  <span>Disconnect</span>
                </button>
              </div>
            </div>

            {/* Recent Inbox Messages */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-white">Recent Gmail Threads</div>
              {emails.length === 0 ? (
                <div className="rounded-xl border border-white/8 bg-[#171A21] p-4 text-xs text-gray-400">
                  Click Refresh Inbox to load recent messages.
                </div>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto">
                  {emails.map((mail) => (
                    <div
                      key={mail.id}
                      className="rounded-lg border border-white/8 bg-[#171A21] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white truncate">{mail.subject}</span>
                        <span className="shrink-0 text-[10px] text-gray-500">{mail.date}</span>
                      </div>
                      <div className="text-[11px] text-[#FF5A1F] truncate">{mail.from}</div>
                      <p className="text-[11px] text-gray-400 line-clamp-2">{mail.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Send Email Brief Form */}
            <form
              onSubmit={handleRequestSend}
              className="rounded-xl border border-white/10 bg-[#171A21] p-4 space-y-3 text-xs"
            >
              <div className="font-semibold text-white">Send Trade Brief via Gmail</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-gray-400">Recipient Email</label>
                  <input
                    required
                    type="email"
                    value={toInput}
                    onChange={(e) => setToInput(e.target.value)}
                    placeholder="trader@example.com"
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-400">Subject</label>
                  <input
                    required
                    value={subjectInput}
                    onChange={(e) => setSubjectInput(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-gray-400">Message</label>
                <textarea
                  rows={3}
                  value={bodyInput}
                  onChange={(e) => setBodyInput(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-lg bg-[#FF5A1F] px-3.5 py-2 font-semibold text-white hover:bg-[#FF703D]"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Review & Send Email</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Explicit User Confirmation Dialog before Sending Email */}
        {confirmSendOpen && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs space-y-3">
            <div className="flex items-start gap-2 text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <div className="font-semibold text-white">Confirm Sending Email via Gmail</div>
                <p className="mt-1">
                  Send email to <strong className="text-white">{toInput}</strong> with subject{' '}
                  <strong className="text-white">"{subjectInput}"</strong>?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSendOpen(false)}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-gray-300 hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmedSend}
                disabled={isSending}
                className="rounded-lg bg-[#FF5A1F] px-3.5 py-1.5 font-semibold text-white hover:bg-[#FF703D] disabled:opacity-60"
              >
                {isSending ? 'Sending...' : 'Confirm & Send'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
