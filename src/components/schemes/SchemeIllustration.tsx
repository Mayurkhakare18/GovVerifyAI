/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface SchemeIllustrationProps {
  categoryKey?: string;
  className?: string;
}

interface PaletteSpec {
  bg: string;
  accent: string;
  soft: string;
  stroke: string;
}

const PALETTES: Record<string, PaletteSpec> = {
  'education-scholarships': { bg: '#EEF4FF', accent: '#1D4ED8', soft: '#DBEAFE', stroke: '#1E40AF' },
  'agriculture-farmers': { bg: '#ECFDF5', accent: '#047857', soft: '#D1FAE5', stroke: '#065F46' },
  'health-healthcare': { bg: '#FFF1F2', accent: '#BE123C', soft: '#FFE4E6', stroke: '#9F1239' },
  'women-empowerment': { bg: '#FDF4FF', accent: '#A21CAF', soft: '#FAE8FF', stroke: '#86198F' },
  'employment-skill-development': { bg: '#FFF7ED', accent: '#C2410C', soft: '#FFEDD5', stroke: '#9A3412' },
  'housing-rural-development': { bg: '#F0F9FF', accent: '#0369A1', soft: '#E0F2FE', stroke: '#075985' },
  'business-entrepreneurship': { bg: '#FEFCE8', accent: '#A16207', soft: '#FEF9C3', stroke: '#854D0E' },
  'financial-assistance': { bg: '#F0FDFA', accent: '#0F766E', soft: '#CCFBF1', stroke: '#115E59' },
  'social-welfare': { bg: '#F5F3FF', accent: '#5B21B6', soft: '#EDE9FE', stroke: '#4C1D95' },
  'pension-senior-citizens': { bg: '#F8FAFC', accent: '#334155', soft: '#E2E8F0', stroke: '#1E293B' },
};

export const SchemeIllustration: React.FC<SchemeIllustrationProps> = ({
  categoryKey = 'social-welfare',
  className = 'w-full h-36',
}) => {
  const palette = PALETTES[categoryKey] || PALETTES['social-welfare'];

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center border-b border-slate-200/80 ${className}`}
      style={{ backgroundColor: palette.bg }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 320 140"
        className="w-full h-full max-w-[320px]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Subtle civic geometric backdrop */}
        <circle cx="264" cy="30" r="46" fill={palette.soft} opacity="0.7" />
        <circle cx="52" cy="118" r="38" fill={palette.soft} opacity="0.7" />
        <rect x="28" y="24" width="120" height="10" rx="5" fill="#FFFFFF" opacity="0.85" />
        <rect x="28" y="42" width="84" height="8" rx="4" fill={palette.soft} />
        <rect x="28" y="58" width="98" height="8" rx="4" fill="#FFFFFF" opacity="0.85" />

        {/* Central Civic Emblem Frame */}
        <rect
          x="184"
          y="26"
          width="96"
          height="88"
          rx="18"
          fill="#FFFFFF"
          stroke={palette.soft}
          strokeWidth="2"
        />
        <circle cx="232" cy="70" r="28" fill={palette.soft} />

        {/* Category-specific minimalist icon geometry */}
        {categoryKey === 'education-scholarships' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M210 66L232 55L254 66L232 77L210 66Z" fill="#FFFFFF" />
            <path d="M219 71V83C219 86 225 89 232 89C239 89 245 86 245 83V71" />
            <path d="M254 66V81" />
          </g>
        )}

        {categoryKey === 'agriculture-farmers' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M232 88V58" />
            <path d="M232 72C222 72 216 64 218 55C227 55 232 62 232 72Z" fill="#FFFFFF" />
            <path d="M232 66C242 66 248 58 246 49C237 49 232 56 232 66Z" fill="#FFFFFF" />
            <path d="M214 88H250" />
          </g>
        )}

        {categoryKey === 'health-healthcare' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path
              d="M232 88C232 88 213 76 213 62C213 55 218 51 224 51C228 51 230 53 232 56C234 53 236 51 240 51C246 51 251 55 251 62C251 76 232 88 232 88Z"
              fill="#FFFFFF"
            />
            <path d="M232 63V73M227 68H237" />
          </g>
        )}

        {categoryKey === 'women-empowerment' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="232" cy="59" r="9" fill="#FFFFFF" />
            <path d="M216 86C218 76 225 72 232 72C239 72 246 76 248 86" fill="#FFFFFF" />
            <path d="M249 52L252 58L258 59L253 63L254 69L249 66L244 69L245 63L240 59L246 58L249 52Z" fill="#FFFFFF" />
          </g>
        )}

        {categoryKey === 'employment-skill-development' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="213" y="59" width="38" height="27" rx="5" fill="#FFFFFF" />
            <path d="M224 59V53C224 51 225 50 227 50H237C239 50 240 51 240 53V59" />
            <path d="M213 71H251" />
          </g>
        )}

        {categoryKey === 'housing-rural-development' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M212 69L232 51L252 69" />
            <path d="M218 65V87H246V65" fill="#FFFFFF" />
            <rect x="228" y="74" width="8" height="13" fill={palette.soft} />
          </g>
        )}

        {categoryKey === 'business-entrepreneurship' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M213 62L218 51H246L251 62H213Z" fill="#FFFFFF" />
            <rect x="216" y="62" width="32" height="25" rx="3" fill="#FFFFFF" />
            <path d="M228 87V74H236V87" />
          </g>
        )}

        {categoryKey === 'financial-assistance' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="212" y="55" width="40" height="28" rx="6" fill="#FFFFFF" />
            <path d="M224 62H240M224 69H238M230 62C235 62 236 69 230 71L239 79" />
          </g>
        )}

        {categoryKey === 'social-welfare' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M232 50L248 56V69C248 79 240 86 232 89C224 86 216 79 216 69V56L232 50Z" fill="#FFFFFF" />
            <path d="M226 69L230 73L239 64" />
          </g>
        )}

        {categoryKey === 'pension-senior-citizens' && (
          <g stroke={palette.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="225" cy="59" r="7" fill="#FFFFFF" />
            <circle cx="241" cy="61" r="6" fill="#FFFFFF" />
            <path d="M213 86C214 77 220 73 226 73C232 73 237 77 238 86" />
            <path d="M237 86C238 79 242 75 247 75C251 75 253 79 254 86" />
          </g>
        )}

        {/* Small Sovereign Document Lines Bottom Left */}
        <rect x="28" y="80" width="76" height="28" rx="8" fill="#FFFFFF" stroke={palette.soft} strokeWidth="1.5" />
        <circle cx="42" cy="94" r="6" fill={palette.accent} opacity="0.2" />
        <circle cx="42" cy="94" r="3" fill={palette.accent} />
        <rect x="54" y="89" width="38" height="4" rx="2" fill={palette.accent} opacity="0.65" />
        <rect x="54" y="97" width="26" height="4" rx="2" fill={palette.soft} />
      </svg>
    </div>
  );
};
