import React, { useState } from 'react';
import { ArchitecturalBackdrop } from './components/ArchitecturalBackdrop';
import { CommandPalette } from './components/CommandPalette';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { LumaProvider, useLuma } from './context/LumaContext';
import { AIProvidersPage } from './pages/AIProvidersPage';
import { AgentWorkspacePage } from './pages/AgentWorkspacePage';
import { BotBuilderPage } from './pages/BotBuilderPage';
import { ComputerControlPage } from './pages/ComputerControlPage';
import { SelfRepairPage } from './pages/SelfRepairPage';
import { MemoryCenterPage } from './pages/MemoryCenterPage';
import { SkillLibraryPage } from './pages/SkillLibraryPage';
import { TelegramCenterPage } from './pages/TelegramCenterPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { AgentMemoryAndSkillsPage, SettingsPage } from './pages/LogsAndSettingsPages';
import { MCPMarketplacePage } from './pages/MCPMarketplacePage';
import { MyBotsPage } from './pages/MyBotsPage';
import { OverviewPage } from './pages/OverviewPage';
import {
  BacktestingPage,
  OpenPositionsPage,
  OrdersPage,
  PaperTradingPage,
  PortfolioPage,
} from './pages/PortfolioAndExecutionPages';
import { SignalsPage, StrategiesPage } from './pages/StrategiesAndSignalsPage';
import { TradingTerminalPage } from './pages/TradingTerminalPage';
import { WalletPage } from './pages/WalletPage';

const LumaShell: React.FC = () => {
  const { activePage, safety, clearEmergencyStop } = useLuma();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <OverviewPage />;
      case 'terminal':
        return <TradingTerminalPage />;
      case 'markets':
        return <TradingTerminalPage initialTab="markets" />;
      case 'wallet':
        return <WalletPage />;
      case 'bots':
        return <MyBotsPage />;
      case 'bot-builder':
        return <BotBuilderPage />;
      case 'agent-workspace':
        return <AgentWorkspacePage />;
      case 'computer-control':
        return <ComputerControlPage />;
      case 'self-repair':
        return <SelfRepairPage />;
      case 'memory-center':
        return <MemoryCenterPage />;
      case 'skill-library':
        return <SkillLibraryPage />;
      case 'telegram-center':
        return <TelegramCenterPage />;
      case 'strategies':
        return <StrategiesPage />;
      case 'signals':
        return <SignalsPage />;
      case 'portfolio':
        return <PortfolioPage />;
      case 'positions':
        return <OpenPositionsPage />;
      case 'orders':
        return <OrdersPage />;
      case 'backtesting':
        return <BacktestingPage />;
      case 'paper-trading':
        return <PaperTradingPage />;
      case 'ai-providers':
        return <AIProvidersPage />;
      case 'integrations':
        return <IntegrationsPage />;
      case 'mcp-marketplace':
        return <MCPMarketplacePage />;
      case 'activity-logs':
        return <AgentMemoryAndSkillsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <OverviewPage />;
    }
  };

  return (
    <div className="relative flex min-h-screen bg-[#F7F8FA] text-[#0D0303]">
      <ArchitecturalBackdrop />

      <div className="relative z-10 flex min-h-screen w-full">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar onOpenMobileNav={() => setMobileNavOpen(true)} />

          {safety.emergencyStopped && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/40 bg-rose-950/90 px-6 py-2.5 text-xs text-rose-100">
              <span>
                <strong>Global Emergency STOP Active:</strong> All automated trading bots are stopped and order execution is locked.
              </span>
              <button
                type="button"
                onClick={clearEmergencyStop}
                className="rounded-md bg-amber-500 px-3 py-1 font-semibold text-black hover:bg-amber-400"
              >
                Resume Paper Sandbox
              </button>
            </div>
          )}

          <main className="w-full flex-1 p-3 sm:p-4 lg:p-5">
            {renderPage()}
          </main>
        </div>
      </div>

      <CommandPalette />
    </div>
  );
};

export default function App() {
  return (
    <LumaProvider>
      <LumaShell />
    </LumaProvider>
  );
}
