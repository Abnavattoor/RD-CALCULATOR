import React from 'react';
import { Calculator, History } from 'lucide-react';

interface HeaderProps {
  hasData?: boolean;
  historyCount?: number;
  onOpenHistory?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  historyCount = 0,
  onOpenHistory,
}) => {
  return (
    <header className="bg-white border-b border-gray-200 px-6 sm:px-8 py-5 flex items-center justify-between shrink-0">
      <div className="flex items-center gap-3.5">
        <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
          <Calculator className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900">
            RD MATURITY CALCULATOR
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Personal Ledger (RD) Processing System
          </p>
        </div>
      </div>

      {onOpenHistory && (
        <button
          type="button"
          onClick={onOpenHistory}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-700 transition-colors cursor-pointer"
        >
          <History className="w-4 h-4 text-blue-600" />
          <span className="hidden sm:inline">Calculation History</span>
          {historyCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-800 text-[10px] font-extrabold font-mono">
              {historyCount}
            </span>
          )}
        </button>
      )}
    </header>
  );
};

