import { useEffect, useState } from "react";
import { AlertCircle, RefreshCw, WifiOff, X, Zap } from "lucide-react";
import type { ApiErrorDiagnostic } from "../../shared/types.ts";

interface ErrorNoticeProps {
  diagnostic: ApiErrorDiagnostic;
  canRetry: boolean;
  onRetry: () => void;
  onSwitchFast: () => void;
  onSwitchOffline: () => void;
  onDismiss: () => void;
}

export function ErrorNotice({
  diagnostic,
  canRetry,
  onRetry,
  onSwitchFast,
  onSwitchOffline,
  onDismiss,
}: ErrorNoticeProps) {
  const [countdown, setCountdown] = useState<number>(diagnostic.retryAfterSeconds ?? 0);

  useEffect(() => {
    setCountdown(diagnostic.retryAfterSeconds ?? 0);
  }, [diagnostic]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  const isRateLimit =
    diagnostic.errorCode === "RATE_LIMIT_RPM" ||
    diagnostic.errorCode === "RATE_LIMIT_RPD" ||
    diagnostic.errorCode === "QUOTA_BILLING";

  return (
    <div
      role="alert"
      className="mb-6 bg-surface border border-accent/35 rounded-xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h3 className="text-sm font-semibold text-ink">
                {diagnostic.errorTitle}
              </h3>
              <span className="text-[11px] font-mono text-ink-muted">
                {diagnostic.errorCode}
              </span>
              {countdown > 0 && (
                <>
                  <span aria-hidden="true" className="text-ink-muted text-xs">·</span>
                  <span className="text-xs font-mono tabular-nums text-accent">
                    повтор через {countdown} с
                  </span>
                </>
              )}
            </div>
            <p className="text-sm text-ink-secondary leading-relaxed">
              {diagnostic.error}
            </p>
            {diagnostic.suggestion && (
              <p className="text-xs text-ink-muted leading-relaxed">
                {diagnostic.suggestion}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          aria-label="Закрыть сообщение об ошибке"
          onClick={onDismiss}
          className="text-ink-muted hover:text-ink cursor-pointer shrink-0 p-1"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {canRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={countdown > 0}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {countdown > 0 ? `Повторить (${countdown} с)` : "Повторить запрос"}
          </button>
        )}

        {isRateLimit && (
          <button
            type="button"
            onClick={onSwitchFast}
            className="px-3.5 py-2 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5 text-ink-secondary" />
            Быстрый движок
          </button>
        )}

        <button
          type="button"
          onClick={onSwitchOffline}
          className="px-3.5 py-2 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <WifiOff className="w-3.5 h-3.5 text-ink-secondary" />
          Озвучить офлайн (без лимитов)
        </button>
      </div>
    </div>
  );
}
