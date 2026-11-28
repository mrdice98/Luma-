import React from 'react';

interface AppIconConfig {
  src: string;
  fit: 'cover' | 'contain-white';
}

const APP_ICON_MAP: Record<string, AppIconConfig> = {
  discord: { src: '/assets/app-icons/discord.jpg', fit: 'cover' },
  whatsapp: { src: '/assets/app-icons/whatsapp.jpg', fit: 'cover' },
  telegram: { src: '/assets/app-icons/telegram.jpg', fit: 'cover' },
  slack: { src: '/assets/app-icons/slack.jpg', fit: 'contain-white' },
  gmail: { src: '/assets/app-icons/gmail.jpg', fit: 'contain-white' },
  mt4: { src: '/assets/app-icons/mt4.jpg', fit: 'contain-white' },
  mt5: { src: '/assets/app-icons/mt5.jpg', fit: 'contain-white' },
  coinbase: { src: '/assets/app-icons/coinbase.jpg', fit: 'cover' },
  bybit: { src: '/assets/app-icons/bybit.jpg', fit: 'cover' },
  binance: { src: '/assets/app-icons/binance.jpg', fit: 'cover' },
  deriv: { src: '/assets/app-icons/deriv.jpg', fit: 'contain-white' },
  shopify: { src: '/assets/app-icons/shopify.jpg', fit: 'contain-white' },
  whop: { src: '/assets/app-icons/whop.jpg', fit: 'cover' },
  ctrader: { src: '/assets/app-icons/ctrader.jpg', fit: 'cover' },
  tradingview: { src: '/assets/app-icons/tradingview.jpg', fit: 'cover' },
};

export function resolveAppIcon(idOrName: string): AppIconConfig | null {
  const key = idOrName.toLowerCase();
  if (APP_ICON_MAP[key]) return APP_ICON_MAP[key];

  if (key.includes('discord')) return APP_ICON_MAP.discord;
  if (key.includes('whatsapp')) return APP_ICON_MAP.whatsapp;
  if (key.includes('telegram')) return APP_ICON_MAP.telegram;
  if (key.includes('slack')) return APP_ICON_MAP.slack;
  if (key.includes('gmail')) return APP_ICON_MAP.gmail;
  if (key.includes('mt4') || key.includes('metatrader 4')) return APP_ICON_MAP.mt4;
  if (key.includes('mt5') || key.includes('metatrader 5')) return APP_ICON_MAP.mt5;
  if (key.includes('coinbase')) return APP_ICON_MAP.coinbase;
  if (key.includes('bybit')) return APP_ICON_MAP.bybit;
  if (key.includes('binance')) return APP_ICON_MAP.binance;
  if (key.includes('deriv')) return APP_ICON_MAP.deriv;
  if (key.includes('shopify')) return APP_ICON_MAP.shopify;
  if (key.includes('whop')) return APP_ICON_MAP.whop;
  if (key.includes('ctrader')) return APP_ICON_MAP.ctrader;
  if (key.includes('tradingview')) return APP_ICON_MAP.tradingview;

  return null;
}

interface AppLogoProps {
  id: string;
  name: string;
  shortCode: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppLogoProps['size']>, string> = {
  xs: 'h-5 w-5 rounded',
  sm: 'h-8 w-8 rounded-lg text-[10px]',
  md: 'h-10 w-10 rounded-lg text-xs',
  lg: 'h-11 w-11 rounded-xl text-sm',
};

export const AppLogo: React.FC<AppLogoProps> = ({
  id,
  name,
  shortCode,
  size = 'md',
  className = '',
}) => {
  const icon = resolveAppIcon(id) ?? resolveAppIcon(name);
  const sizeCls = SIZE_CLASSES[size];

  if (icon) {
    return (
      <div
        className={`shrink-0 overflow-hidden border border-white/15 ${
          icon.fit === 'contain-white' ? 'bg-white' : 'bg-[#0D0F14]'
        } ${sizeCls} ${className}`}
      >
        <img
          src={icon.src}
          alt={`${name} icon`}
          className={`h-full w-full ${
            icon.fit === 'contain-white' ? 'object-contain p-0.5' : 'object-cover'
          }`}
        />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center border border-white/12 bg-[#171A21] font-display font-bold text-[#FF5A1F] ${sizeCls} ${className}`}
    >
      {shortCode}
    </div>
  );
};
