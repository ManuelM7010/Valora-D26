import React from 'react';
import { useValora } from '../../context/ValoraContext';
import { formatMoney } from '../../utils/format';

interface MoneyTextProps {
  cents: number;
  showSign?: boolean;
  compact?: boolean;
  className?: string;
}

export const MoneyText: React.FC<MoneyTextProps> = ({ cents, showSign, compact, className = '' }) => {
  const { privacyMode, currencySymbol } = useValora();
  return (
    <span className={`font-mono tabular-nums ${privacyMode ? 'privacy-blur' : ''} ${className}`}>
      {formatMoney(cents, { symbol: currencySymbol, showSign, compact })}
    </span>
  );
};
