import React, { useEffect, useRef, useState } from 'react';
import { Bot, MessageSquare, Send, Sparkles, User, Wifi, WifiOff } from 'lucide-react';
import { useLuma } from '../context/LumaContext';
import type { MarketChatMessage, MarketInstrument } from '../types/luma';

interface MarketChatPanelProps {
  instrument: MarketInstrument;
  timeframe?: string;
}

const AGENT_TARGETS = [
  { id: 'luma', label: '@LUMA' },
  { id: 'scout', label: '@SCOUT' },
  { id: 'forge', label: '@FORGE' },
  { id: 'pulse', label: '@PULSE' },
  { id: 'guardian', label: '@GUARDIAN' },
] as const;

export const MarketChatPanel: React.FC<MarketChatPanelProps> = ({
  instrument,
  timeframe = '1H',
}) => {
  const { agents } = useLuma();
  const [roomMode, setRoomMode] = useState<'symbol' | 'all'>('symbol');
  const activeRoom = roomMode === 'all' ? 'ALL' : instrument.symbol.toUpperCase();

  const [messages, setMessages] = useState<MarketChatMessage[]>([]);
  const [inputVal, setInputVal] = useState('');
  const [targetAgent, setTargetAgent] = useState<string>('luma');
  const [streamConnected, setStreamConnected] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(160, Math.max(38, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
  }, [inputVal]);

  // Connect to real-time SSE Market Chat Stream
  useEffect(() => {
    setChatError(null);
    const url = `/api/market-chat/stream?symbol=${encodeURIComponent(activeRoom)}`;
    const es = new EventSource(url);

    es.onopen = () => {
      setStreamConnected(true);
    };

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as {
          type?: 'init' | 'message';
          messages?: MarketChatMessage[];
          message?: MarketChatMessage;
        };
        if (data.type === 'init' && Array.isArray(data.messages)) {
          setMessages(data.messages);
          setStreamConnected(true);
        } else if (data.type === 'message' && data.message) {
          const incoming = data.message;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming].slice(-100);
          });
        }
      } catch {
        // Ignore malformed SSE packets
      }
    };

    es.onerror = () => {
      setStreamConnected(false);
    };

    return () => {
      es.close();
      setStreamConnected(false);
    };
  }, [activeRoom]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const sendMessageText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;
    setSending(true);
    setChatError(null);

    try {
      const resp = await fetch('/api/market-chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: activeRoom,
          senderName: 'You',
          content: text,
          agentId: targetAgent,
          marketContext: {
            symbol: instrument.symbol,
            timeframe,
            price: instrument.price,
            decimals: instrument.decimals,
            changePercent: instrument.changePercent,
            high24h: instrument.high24h,
            low24h: instrument.low24h,
          },
        }),
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        setChatError(errBody.error ?? 'Failed to send chat message.');
      } else {
        setInputVal('');
      }
    } catch {
      setChatError('Network error sending message to live market chat.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessageText(inputVal);
  };

  const quickPrompts = [
    `Analyze ${instrument.symbol} ${timeframe} chart`,
    `Long or Short ${instrument.symbol}?`,
    `Key S/R levels @scout`,
    `Risk check @guardian`,
  ];

  return (
    <div className="flex flex-col rounded-xl border border-[#2A2E39] bg-[#131722] p-3.5">
      {/* Header + Room Switcher */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2E39] pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="h-4 w-4 shrink-0 text-[#2962FF]" />
          <div className="min-w-0">
            <h3 className="truncate font-display text-xs font-bold uppercase tracking-wide text-white">
              Real-Time Market Chat
            </h3>
            <div className="flex items-center gap-1.5 text-[10px] text-gray-400">
              <span>{roomMode === 'all' ? 'All Assets Feed' : instrument.symbol}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                {streamConnected ? (
                  <>
                    <Wifi className="h-3 w-3" />
                    <span>Live SSE</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3 text-amber-400" />
                    <span className="text-amber-400">Reconnecting</span>
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center rounded-md border border-[#2A2E39] bg-[#1E222D] p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => setRoomMode('symbol')}
            className={`rounded px-2 py-1 font-semibold whitespace-nowrap transition-colors ${
              roomMode === 'symbol' ? 'bg-[#2962FF] text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            {instrument.symbol}
          </button>
          <button
            type="button"
            onClick={() => setRoomMode('all')}
            className={`rounded px-2 py-1 font-semibold whitespace-nowrap transition-colors ${
              roomMode === 'all' ? 'bg-[#2962FF] text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            All Markets
          </button>
        </div>
      </div>

      {/* Live Chat Stream */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-[260px] max-h-[360px] overflow-y-auto space-y-2.5 pr-1"
      >
        {messages.map((m) => (
          <div key={m.id} className="flex items-start gap-2 text-xs">
            <div
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-bold text-black"
              style={{ backgroundColor: m.avatarColor }}
            >
              {m.isAgent ? (
                <Bot className="h-3.5 w-3.5 text-black" />
              ) : (
                <User className="h-3.5 w-3.5 text-black" />
              )}
            </div>
            <div className="flex-1 min-w-0 rounded-lg border border-[#2A2E39] bg-[#1E222D] p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold text-white truncate">{m.senderName}</span>
                  <span className="text-[10px] text-gray-400 truncate">{m.senderRole}</span>
                  {typeof m.priceSnapshot === 'number' && (
                    <span className="font-mono-tabular text-[10px] text-[#089981]">
                      @ {m.priceSnapshot.toFixed(instrument.decimals)}
                    </span>
                  )}
                </div>
                <span className="font-mono-tabular text-[10px] text-gray-500 shrink-0">
                  {m.timestamp}
                </span>
              </div>
              <p className="leading-relaxed text-gray-200 break-words">{m.content}</p>
            </div>
          </div>
        ))}
        {sending && (
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <Sparkles className="h-3 w-3 animate-spin text-[#2962FF]" />
            <span>Dispatching to live desk & AI agents...</span>
          </div>
        )}
      </div>

      {chatError && (
        <div className="mt-2 rounded border border-rose-500/30 bg-rose-950/30 px-2.5 py-1.5 text-[11px] text-rose-200">
          {chatError}
        </div>
      )}

      {/* Agent Target Selector + Quick Prompts */}
      <div className="mt-2.5 space-y-2 border-t border-[#2A2E39] pt-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {AGENT_TARGETS.map((ag) => {
            const exists = agents.some((a) => a.id === ag.id);
            if (!exists) return null;
            return (
              <button
                key={ag.id}
                type="button"
                onClick={() => setTargetAgent(ag.id)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  targetAgent === ag.id
                    ? 'bg-[#2962FF] text-white'
                    : 'bg-[#1E222D] text-gray-400 hover:text-white'
                }`}
              >
                {ag.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1">
          {quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => void sendMessageText(qp)}
              className="rounded border border-[#2A2E39] bg-[#1E222D] px-2 py-1 text-[10px] text-gray-300 hover:border-[#2962FF] hover:text-white transition-colors"
            >
              {qp}
            </button>
          ))}
        </div>

        {/* Input Form */}
        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={1}
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessageText(inputVal);
              }
            }}
            placeholder={`Ask ${targetAgent.toUpperCase()} about ${instrument.symbol}...`}
            className="chat-scroller flex-1 min-w-0 min-h-[38px] max-h-[160px] resize-none overflow-y-auto rounded-lg border border-[#2A2E39] bg-black py-2 px-3 text-xs leading-relaxed text-white placeholder-gray-500 outline-none focus:border-[#2962FF] transition-[height] duration-150 ease-out"
          />
          <button
            type="submit"
            disabled={sending || !inputVal.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2962FF] text-white hover:bg-[#1E53E5] disabled:opacity-40 transition-colors"
            aria-label="Send market chat message"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
