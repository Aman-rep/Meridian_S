import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { SignalAction } from '../lib/types';

export function getSignalColorClass(action: SignalAction): string {
  if (action === 'LONG') return 'text-emerald-400';
  if (action === 'SHORT') return 'text-rose-400';
  return 'text-slate-400';
}

export function getScoreColorClass(score: number): string {
  if (score >= 22) return 'text-emerald-400';
  if (score <= -22) return 'text-rose-400';
  return 'text-slate-300';
}

export function formatSignedScore(score: number): string {
  return score > 0 ? `+${score}` : `${score}`;
}

interface SignalTextProps {
  action: SignalAction;
  showIcon?: boolean;
  className?: string;
}

/** Accessible, hue-independent signal indicator (text + directional arrow). */
export function SignalText({ action, showIcon = true, className = '' }: SignalTextProps) {
  const label = action === 'LONG' ? 'Long' : action === 'SHORT' ? 'Short' : 'Neutral';
  const color = getSignalColorClass(action);

  return (
    <span className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${color} ${className}`}>
      {showIcon && action === 'LONG' && <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {showIcon && action === 'SHORT' && <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {showIcon && action === 'NEUTRAL' && <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}
