import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Clock,
  RefreshCw,
  Server,
  Wifi,
  WifiOff,
  X,
  AlertTriangle,
} from 'lucide-react';
import { APP_VERSION } from '../brand/brand';
import { apiUrl } from '../lib/api';
import {
  getInstanceHealthSnapshot,
  getRankedInvidiousInstances,
  getRankedPipedInstances,
  type CircuitState,
} from '../services/sources/instanceHealth';
import { useModalFocusTrap } from '../utils/a11yFocusTrap';
import { ReFourXMark } from './KlyxLogo';

interface InstanceRow {
  url: string;
  host: string;
  group: 'Piped' | 'Invidious';
  state: CircuitState;
  avgLatencyMs: number;
  consecutiveFailures: number;
  cooldownRemainingSec: number;
}

interface SourceStatusViewProps {
  open: boolean;
  fullPage?: boolean;
  onClose: () => void;
}

function collectInstanceRows(): InstanceRow[] {
  const now = Date.now();
  const toRow = (url: string, group: 'Piped' | 'Invidious'): InstanceRow => {
    const snap = getInstanceHealthSnapshot(url, now);
    let host = url;
    try {
      host = new URL(url).hostname;
    } catch {
      host = url;
    }
    return {
      url,
      host,
      group,
      state: snap.state,
      avgLatencyMs: snap.avgLatencyMs,
      consecutiveFailures: snap.consecutiveFailures,
      cooldownRemainingSec: Math.ceil(snap.cooldownRemainingMs / 1000),
    };
  };

  return [
    ...getRankedPipedInstances().map((u) => toRow(u, 'Piped')),
    ...getRankedInvidiousInstances().map((u) => toRow(u, 'Invidious')),
  ];
}

export const SourceStatusView: React.FC<SourceStatusViewProps> = ({
  open,
  fullPage = false,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [rows, setRows] = useState<InstanceRow[]>(() => collectInstanceRows());
  const [checking, setChecking] = useState(false);
  const [apiHealth, setApiHealth] = useState<{
    ok: boolean | null;
    latencyMs: number | null;
    checkedAt: string | null;
  }>({ ok: null, latencyMs: null, checkedAt: null });

  const refreshStatus = useCallback(async () => {
    setChecking(true);
    setRows(collectInstanceRows());
    const start = performance.now();
    try {
      const res = await fetch(apiUrl('/api/health'), { cache: 'no-store' });
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      setApiHealth({
        ok: res.ok,
        latencyMs,
        checkedAt: new Date().toLocaleTimeString('id-ID'),
      });
    } catch {
      setApiHealth({
        ok: false,
        latencyMs: null,
        checkedAt: new Date().toLocaleTimeString('id-ID'),
      });
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshStatus();
  }, [open, refreshStatus]);

  useModalFocusTrap(open && !fullPage, containerRef, onClose);

  if (!open) return null;

  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const healthyCount = rows.filter((r) => r.state === 'CLOSED').length;
  const probingCount = rows.filter((r) => r.state === 'HALF_OPEN').length;
  const openCount = rows.filter((r) => r.state === 'OPEN').length;

  const content = (
    <div
      ref={containerRef}
      tabIndex={-1}
      className={
        fullPage
          ? 'w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6 focus:outline-none'
          : 'w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl bg-[#0C1322] border border-white/[0.08] shadow-[0_24px_80px_rgba(0,0,0,0.85)] p-5 sm:p-6 space-y-5 focus:outline-none'
      }
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#0F172A] border border-[#38BDF8]/30 flex items-center justify-center shrink-0">
            <ReFourXMark size={24} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-[#38BDF8]">/status</span>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] text-[#8E9690]">ReFourX v{APP_VERSION}</span>
            </div>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#F4F7F4] tracking-tight">
              Status Sumber &amp; Mesin Streaming
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={checking}
            onClick={() => void refreshStatus()}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#0F172A] hover:bg-[#141E33] border border-white/[0.08] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#38BDF8] ${checking ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={fullPage ? 'Kembali ke ReFourX' : 'Tutup Status Sumber'}
            className="min-w-[40px] min-h-[40px] px-3 rounded-xl bg-[#0F172A] hover:bg-[#141E33] border border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4] inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            {fullPage ? (
              <>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali</span>
              </>
            ) : (
              <X className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-[#0F172A] border border-white/[0.08] p-3.5 flex items-start gap-2.5">
          {isOnline ? (
            <Wifi className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
          ) : (
            <WifiOff className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <p className="text-[11px] text-[#8E9690]">Koneksi Perangkat</p>
            <p className="text-sm font-bold text-[#F4F7F4]">
              {isOnline ? 'Online' : 'Offline (Mode Lokal)'}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#0F172A] border border-white/[0.08] p-3.5 flex items-start gap-2.5">
          <Server className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-[11px] text-[#8E9690]">Backend ReFourX (/api/health)</p>
            <p className="text-sm font-bold text-[#F4F7F4] font-mono tabular-nums">
              {apiHealth.ok === null
                ? 'Memeriksa...'
                : apiHealth.ok
                  ? `Aktif · ${apiHealth.latencyMs} ms`
                  : 'Mode Fallback Lokal'}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#0F172A] border border-white/[0.08] p-3.5 flex items-start gap-2.5">
          <Activity className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-[11px] text-[#8E9690]">Node Sumber Publik</p>
            <p className="text-sm font-bold text-[#F4F7F4] font-mono tabular-nums">
              {healthyCount} Siap · {probingCount} Uji · {openCount} Jeda
            </p>
          </div>
        </div>
      </div>

      {/* Detailed Instance List */}
      <div className="rounded-2xl bg-[#0F172A] border border-white/[0.08] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-white/85">
            Daftar Node Piped &amp; Invidious (Circuit Breaker Otomatis)
          </p>
          {apiHealth.checkedAt && (
            <span className="text-[11px] font-mono text-white/40 inline-flex items-center gap-1">
              <Clock className="w-3 h-3" aria-hidden="true" />
              {apiHealth.checkedAt}
            </span>
          )}
        </div>
        <div className="divide-y divide-white/[0.05]">
          {rows.map((row) => (
            <div
              key={`${row.group}-${row.url}`}
              className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0 flex items-center gap-2.5">
                {row.state === 'CLOSED' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="font-medium text-white truncate">{row.host}</p>
                  <p className="text-[10px] text-white/45">{row.group}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-[11px]">
                <span className="text-white/55">{row.avgLatencyMs} ms</span>
                <span
                  className={`px-2 py-0.5 rounded-md font-semibold ${
                    row.state === 'CLOSED'
                      ? 'bg-[#2563EB]/15 text-[#38BDF8]'
                      : row.state === 'HALF_OPEN'
                        ? 'bg-sky-400/15 text-sky-300'
                        : 'bg-amber-400/15 text-amber-300'
                  }`}
                >
                  {row.state === 'CLOSED'
                    ? 'Siap'
                    : row.state === 'HALF_OPEN'
                      ? 'Uji Ulang'
                      : `Jeda ${row.cooldownRemainingSec}s`}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-white/45 leading-relaxed">
        Saat sebuah node mengalami gangguan atau pembatasan wilayah, ReFourX otomatis berpindah ke
        node sehat berikutnya dalam milidetik tanpa memutus pemutaran Anda.
      </p>
    </div>
  );

  if (fullPage) {
    return (
      <main className="min-h-screen bg-[#080D18] text-[#F4F7F4]">{content}</main>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Status Sumber ReFourX"
      className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {content}
    </div>
  );
};
