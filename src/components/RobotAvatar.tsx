import React from 'react';
import type { Agent, RobotExpression } from '../types/luma';

interface RobotAvatarProps {
  color: string;
  expression?: RobotExpression;
  chassisStyle?: Agent['chassisStyle'];
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  paused?: boolean;
}

const SIZE_MAP = {
  xs: 24,
  sm: 34,
  md: 44,
  lg: 64,
  xl: 96,
};

export const RobotAvatar: React.FC<RobotAvatarProps> = ({
  color,
  expression = 'normal',
  chassisStyle = 'orchestrator',
  size = 'md',
  paused = false,
}) => {
  const px = SIZE_MAP[size];
  const uid = React.useId().replace(/:/g, '');
  const eyeColor = expression === 'error' ? '#EF4444' : expression === 'alert' ? '#F59E0B' : '#FFFFFF';

  const renderEyes = () => {
    if (paused || expression === 'idle') {
      return (
        <g fill={eyeColor} opacity={0.8}>
          <rect x="28" y="42" width="12" height="3.5" rx="1.5" />
          <rect x="48" y="42" width="12" height="3.5" rx="1.5" />
        </g>
      );
    }

    if (expression === 'happy') {
      return (
        <g fill="none" stroke={eyeColor} strokeWidth="3.2" strokeLinecap="round">
          <path d="M29 44 Q34 37 39 44" />
          <path d="M49 44 Q54 37 59 44" />
          <path d="M39 51 Q44 55 49 51" strokeWidth="2.2" />
        </g>
      );
    }

    if (expression === 'alert' || expression === 'error') {
      return (
        <g fill={eyeColor}>
          <polygon points="28,36 40,40 40,45 29,44" />
          <polygon points="60,36 48,40 48,45 59,44" />
          <rect x="38" y="51" width="12" height="2.5" rx="1" opacity={0.8} />
        </g>
      );
    }

    if (expression === 'working') {
      return (
        <g fill={eyeColor}>
          <rect x="28" y="38" width="12" height="7" rx="1.5" />
          <rect x="48" y="38" width="12" height="7" rx="1.5" />
          <rect x="31" y="51" width="6" height="2.5" rx="1" fill={color} />
          <rect x="41" y="51" width="6" height="2.5" rx="1" fill="#FFFFFF" opacity={0.7} />
          <rect x="51" y="51" width="6" height="2.5" rx="1" fill={color} />
        </g>
      );
    }

    if (expression === 'exploring') {
      return (
        <g fill={eyeColor}>
          <rect x="30" y="36" width="11" height="11" rx="2.5" />
          <rect x="50" y="36" width="11" height="11" rx="2.5" />
          <rect x="35" y="40" width="4" height="4" rx="1" fill="#0B0C0F" />
          <rect x="55" y="40" width="4" height="4" rx="1" fill="#0B0C0F" />
        </g>
      );
    }

    // Default crisp pixel-grid LED eyes (inspired by Image 5)
    return (
      <g fill={eyeColor}>
        <rect x="29" y="36" width="4.5" height="4.5" rx="0.8" />
        <rect x="35" y="36" width="4.5" height="4.5" rx="0.8" />
        <rect x="29" y="42" width="4.5" height="4.5" rx="0.8" />
        <rect x="35" y="42" width="4.5" height="4.5" rx="0.8" />

        <rect x="49" y="36" width="4.5" height="4.5" rx="0.8" />
        <rect x="55" y="36" width="4.5" height="4.5" rx="0.8" />
        <rect x="49" y="42" width="4.5" height="4.5" rx="0.8" />
        <rect x="55" y="42" width="4.5" height="4.5" rx="0.8" />
      </g>
    );
  };

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 88 84"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 select-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`shell-${uid}`} x1="18" y1="12" x2="70" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={color} />
          <stop offset="55%" stopColor={color} />
          <stop offset="100%" stopColor="#0F1117" stopOpacity="0.65" />
        </linearGradient>
        <linearGradient id={`metal-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E5E7EB" />
          <stop offset="50%" stopColor="#9CA3AF" />
          <stop offset="100%" stopColor="#4B5563" />
        </linearGradient>
        <linearGradient id={`visor-${uid}`} x1="20" y1="24" x2="68" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#141820" />
          <stop offset="100%" stopColor="#050608" />
        </linearGradient>
      </defs>

      {/* Top antenna / crest variant */}
      {chassisStyle === 'orchestrator' && (
        <g>
          <path d="M29 20 Q44 6 59 20" stroke={`url(#metal-${uid})`} strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <circle cx="44" cy="11" r="4" fill={color} stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="1" />
        </g>
      )}
      {chassisStyle === 'scout' && (
        <g>
          <line x1="33" y1="18" x2="29" y2="9" stroke={`url(#metal-${uid})`} strokeWidth="2.6" strokeLinecap="round" />
          <line x1="55" y1="18" x2="59" y2="9" stroke={`url(#metal-${uid})`} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="29" cy="8.5" r="3" fill={color} />
          <circle cx="59" cy="8.5" r="3" fill={color} />
        </g>
      )}
      {chassisStyle !== 'orchestrator' && chassisStyle !== 'scout' && (
        <rect x="36" y="13" width="16" height="6" rx="3" fill={`url(#metal-${uid})`} />
      )}

      {/* Metallic side earpieces / headphones */}
      <rect x="6" y="30" width="10" height="24" rx="4" fill={`url(#metal-${uid})`} />
      <rect x="4" y="35" width="4" height="14" rx="2" fill="#374151" />
      <rect x="72" y="30" width="10" height="24" rx="4" fill={`url(#metal-${uid})`} />
      <rect x="80" y="35" width="4" height="14" rx="2" fill="#374151" />

      {/* Outer glossy ceramic head shell */}
      <rect x="13" y="17" width="62" height="52" rx="21" fill={color} />
      <rect x="13" y="17" width="62" height="52" rx="21" fill={`url(#shell-${uid})`} fillOpacity="0.35" />

      {/* Specular top rim highlight */}
      <path
        d="M27 21 H61"
        stroke="#FFFFFF"
        strokeOpacity="0.45"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Metallic visor bezel */}
      <rect x="19" y="24" width="50" height="38" rx="14" fill={`url(#metal-${uid})`} />

      {/* Dark optical visor screen */}
      <rect x="21.5" y="26.5" width="45" height="33" rx="12" fill={`url(#visor-${uid})`} />

      {/* Expressive LED Eyes */}
      {renderEyes()}

      {/* Subtle glass reflection */}
      <path
        d="M27 30 H58"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Floating collar ring */}
      <ellipse cx="44" cy="76" rx="20" ry="3.5" fill={color} fillOpacity="0.28" />
    </svg>
  );
};
