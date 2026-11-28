import React, { useState, useEffect } from 'react';
import { Send, Shield, MessageSquare, CheckCircle, AlertCircle, RefreshCw } from 'lucide-react';

export const TelegramCenterPage: React.FC = () => {
  const [config, setConfig] = useState<any>({
    botToken: '',
    allowedUserIds: [],
    isEnabled: false,
    status: 'disconnected',
  });
  const [messages, setMessages] = useState<any[]>([]);
  const [testText, setTestText] = useState('');
  const [newUserId, setNewUserId] = useState('');

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/platform/telegram/status');
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config || {});
        setMessages(data.messages || []);
      }
    } catch {
      // Fallback
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testText.trim()) return;
    await fetch('/api/platform/telegram/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: testText }),
    });
    setTestText('');
    fetchStatus();
  };

  const handleAddUser = async () => {
    if (!newUserId.trim()) return;
    const updatedUsers = [...(config.allowedUserIds || []), newUserId.trim()];
    await fetch('/api/platform/telegram/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowedUserIds: updatedUsers }),
    });
    setNewUserId('');
    fetchStatus();
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-sky-500/10 via-cyan-500/5 to-transparent p-6 border border-sky-500/20 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500 text-white shadow-lg shadow-sky-500/20">
            <Send className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[#0D0303]">Telegram Remote Assistant</h1>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                config.status === 'connected' ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-100 text-neutral-600'
              }`}>
                {config.status.toUpperCase()}
              </span>
            </div>
            <p className="text-sm text-neutral-500">
              Remote natural language task dispatching, trading alerts, and human-in-the-loop approvals.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-6">
          <div className="rounded-2xl bg-white p-5 border border-black/10 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
              <Shield className="h-4 w-4 text-sky-500" /> Authorized User Allowlist
            </h3>
            <p className="text-xs text-neutral-500">Only messages from these Telegram Chat IDs can control LUMA.</p>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Telegram Chat ID (e.g. 12345678)"
                value={newUserId}
                onChange={(e) => setNewUserId(e.target.value)}
                className="flex-1 rounded-xl border border-neutral-200 px-3 py-2 text-xs"
              />
              <button
                onClick={handleAddUser}
                className="px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700"
              >
                Add
              </button>
            </div>

            <div className="space-y-2 pt-2">
              {config.allowedUserIds?.length === 0 ? (
                <p className="text-xs text-neutral-400">No authorized IDs configured.</p>
              ) : (
                config.allowedUserIds?.map((id: string) => (
                  <div key={id} className="p-2 rounded-lg bg-neutral-50 border border-neutral-100 text-xs font-mono text-neutral-700 flex justify-between items-center">
                    <span>{id}</span>
                    <span className="text-[10px] text-emerald-600 font-semibold">Authorized</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl bg-white p-5 border border-black/10 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-sky-500" /> Dispatch Telegram Message
            </h3>
            <form onSubmit={handleSendTest} className="flex gap-2">
              <input
                type="text"
                placeholder="Message to authorized user..."
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                className="flex-1 rounded-xl border border-neutral-200 px-4 py-2 text-xs"
              />
              <button type="submit" className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold">
                Send
              </button>
            </form>

            <div className="space-y-2 pt-2 max-h-80 overflow-y-auto">
              <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block">Recent Conversation Log</span>
              {messages.length === 0 ? (
                <p className="text-xs text-neutral-400 py-4 text-center">No messages sent or received yet.</p>
              ) : (
                messages.map((m: any, i: number) => (
                  <div key={i} className={`p-3 rounded-xl border text-xs ${
                    m.direction === 'outgoing' ? 'bg-sky-50/50 border-sky-100' : 'bg-neutral-50 border-neutral-100'
                  }`}>
                    <div className="flex justify-between items-center text-[10px] text-neutral-400 mb-1">
                      <span className="font-bold text-neutral-700">{m.senderName} ({m.direction})</span>
                      <span>{new Date(m.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p className="text-neutral-800">{m.text}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
