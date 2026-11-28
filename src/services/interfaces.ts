import type {
  AIProvider,
  AgentMessage,
  BacktestResult,
  MCPPlugin,
  Order,
  TradingIntegration,
} from '../types/luma';

/**
 * Backend-ready service contracts for LUMA.
 * The frontend uses clearly labeled Demo adapters behind these interfaces so a
 * Google Antigravity / Node / Python backend can be wired in without UI rewrites.
 */

export interface IAIProviderService {
  testConnection(provider: AIProvider): Promise<{
    ok: boolean;
    latencyMs: number;
    discoveredModels: string[];
    message: string;
  }>;
  discoverModels(providerId: string): Promise<string[]>;
}

export interface IBrokerAdapter {
  testConnection(integration: TradingIntegration): Promise<{
    ok: boolean;
    message: string;
    capabilitiesVerified: string[];
  }>;
  submitPaperOrder(order: Omit<Order, 'id' | 'timestamp'>): Promise<Order>;
}

export interface IMCPClient {
  connectServer(plugin: MCPPlugin): Promise<{ ok: boolean; message: string }>;
  testServer(pluginId: string): Promise<{ ok: boolean; latencyMs: number; message: string }>;
}

export interface IBacktestEngine {
  runSampleBacktest(params: {
    strategyName: string;
    symbol: string;
    timeframe: string;
    dateRange: string;
    initialCapital: number;
  }): Promise<BacktestResult>;
}

export interface IAgentOrchestrator {
  coordinatePrompt(prompt: string, channelId: string): Promise<AgentMessage[]>;
}
