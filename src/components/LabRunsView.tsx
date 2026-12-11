import { t } from "../i18n";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FolderOpen,
  RefreshCw,
  Send,
  Stethoscope,
  Trash2,
} from "lucide-react";

import { api } from "../api/tauri";
import type { DoctorReport, LabRunRecord, PresentMonStatus } from "../types/launcher";

const PORTWATCH_REPORT_URL = "https://portwatch-vi.xyz/lab/#report";
const PORTWATCH_MIN_FRAMES = 300;

function getPresentMonCaptureState(run: LabRunRecord) {
  const frames = run.attachments.presentmon_valid_frames ?? 0;
  const durationSecs = run.attachments.presentmon_duration_secs ?? 0;
  const hasFile = Boolean(run.presentmon_csv_path);
  const isReady = Boolean(run.attachments.presentmon_ready && frames >= PORTWATCH_MIN_FRAMES);
  const warningBadgeText =
    !hasFile || frames < PORTWATCH_MIN_FRAMES
      ? t("Only {frames} frames captured — PortWatch requires ≥ 300 frames / 1+ min", { frames })
      : t("Only {duration}s captured ({frames} frames) — PortWatch requires ≥ 300 frames / 1+ min", {
          duration: durationSecs.toFixed(1),
          frames,
        });
  const listBadgeText =
    !hasFile || frames < PORTWATCH_MIN_FRAMES
      ? t("Only {frames} frames (< 300)", { frames })
      : `${durationSecs.toFixed(0)}s (< 60s)`;
  return { frames, durationSecs, hasFile, isReady, warningBadgeText, listBadgeText };
}

interface LabRunsViewProps {
  runs: LabRunRecord[];
  focusRunId?: string | null;
  presentMonStatus: PresentMonStatus | null;
  onGrantPresentMonEtw: () => void;
  isWindows: boolean;
  onRefreshRuns: () => void;
  onRefreshRun: (runId: string) => void;
  onAttachPresentmon: (runId: string) => void;
  onRevealPresentmon: (csvPath: string | null) => void;
  onCopyObjectiveReport: (runId: string) => Promise<void>;
  onOpenScreenshotsFolder: () => void;
  onOpenExternalUrl: (url: string) => void;
  uploadedLogKeys: Set<string>;
  sharingPerfLog: boolean;
  onSharePerfLog: (run: LabRunRecord) => void;
  onViewRunCharts?: (logPath: string) => void;
  onOpenDoctorReport?: (report: DoctorReport) => void;
  onExportReportZip?: () => void;
  onDeleteRun: (runId: string) => void;
}

function formatEpoch(secs: number): string {
  if (!secs) return t("Unknown");
  return new Date(secs * 1000).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function mbToGb1(mb: number | null): string | null {
  if (mb == null || !Number.isFinite(mb)) return null;
  return (mb / 1024).toFixed(1);
}

function fmt1(v: number | null): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  return v.toFixed(1);
}

function fmtInt(v: number | null, suffix = ""): string {
  if (v == null || !Number.isFinite(v)) return t("N/A");
  return `${Math.round(v)}${suffix}`;
}

function computePortWatchFields(run: LabRunRecord) {
  const version = run.settings_summary.minivi_version.trim().slice(0, 60);
  const native1440 =
    run.settings.console_profile === "series-x" && run.settings.resolution === "4k";

  const upscalerOk =
    (run.settings.upscaler === "dlss" && run.settings.dlss_mode === "quality") ||
    run.settings.upscaler === "fsr";
  const upscalerSlug =
    run.settings.upscaler === "dlss" && run.settings.dlss_mode === "quality"
      ? "dlss"
      : run.settings.upscaler === "fsr"
      ? "fsr"
      : "none";
  const upscalerLabel =
    upscalerSlug === "dlss"
      ? t("DLSS, on Quality")
      : upscalerSlug === "fsr"
      ? t("FSR, on Quality")
      : `${run.settings_summary.upscaler} (${t("fails rule")} — must be Quality)`;

  const frameGenOk = run.settings.frame_gen === "off" && !run.settings.frame_gen_ready;
  const rtOn =
    run.settings.ray_tracing_mode === "hw" ||
    run.settings.ray_tracing_mode === "sw" ||
    (run.settings.ray_tracing && run.settings.ray_tracing_mode !== "off") ||
    run.preset === "portwatch-rt";

  const minutes =
    run.performance.session_duration_secs != null &&
    Number.isFinite(run.performance.session_duration_secs)
      ? Math.max(0, Math.round(run.performance.session_duration_secs / 60))
      : null;

  const explicitCrashes = Math.max(
    run.stability.device_removed_count,
    run.stability.fatal_error_count
  );
  const crashes =
    explicitCrashes > 0
      ? explicitCrashes
      : run.stability.dred_count > 0 ||
        (run.stability.exit_code != null && run.stability.exit_code !== 0)
      ? 1
      : 0;

  const fpsAvg = fmt1(run.performance.avg_fps);
  const fpsLow = fmt1(run.performance.p1_low_fps ?? run.performance.min_fps);
  const fpsMax = fmt1(run.performance.max_fps);

  const vramUsedGb = mbToGb1(run.memory.peak_dedicated_vram_mb);
  const ramMb = run.memory.peak_working_set_mb ?? run.memory.peak_private_commit_mb;
  const ramUsedGb = mbToGb1(ramMb);

  const vramOut =
    (run.memory.peak_shared_vram_mb ?? 0) >= 1024 ||
    (run.memory.peak_dedicated_vram_mb != null &&
      run.memory.min_dxgi_budget_mb != null &&
      run.memory.min_dxgi_budget_mb > 0 &&
      run.memory.peak_dedicated_vram_mb >= run.memory.min_dxgi_budget_mb) ||
    (run.memory.peak_dedicated_vram_mb != null &&
      run.hardware.vram_gb > 0 &&
      run.memory.peak_dedicated_vram_mb >= run.hardware.vram_gb * 960);

  const ramOut =
    run.hardware.ram_gb > 0 &&
    ((run.memory.peak_private_commit_mb != null &&
      run.memory.peak_private_commit_mb >= run.hardware.ram_gb * 950) ||
      (run.memory.peak_working_set_mb != null &&
        run.memory.peak_working_set_mb >= run.hardware.ram_gb * 900));

  const allRulesOk = native1440 && upscalerOk && frameGenOk;

  return {
    version,
    native1440,
    upscalerOk,
    upscalerSlug,
    upscalerLabel,
    frameGenOk,
    rtOn,
    minutes,
    crashes,
    fpsAvg,
    fpsLow,
    fpsMax,
    vramUsedGb,
    ramUsedGb,
    vramOut,
    ramOut,
    allRulesOk,
  };
}

export function LabRunsView({
  runs,
  focusRunId,
  presentMonStatus,
  onGrantPresentMonEtw,
  isWindows,
  onRefreshRuns,
  onRefreshRun,
  onAttachPresentmon,
  onRevealPresentmon,
  onCopyObjectiveReport,
  onOpenScreenshotsFolder,
  onOpenExternalUrl,
  uploadedLogKeys,
  sharingPerfLog,
  onSharePerfLog,
  onViewRunCharts,
  onOpenDoctorReport,
  onExportReportZip,
  onDeleteRun,
}: LabRunsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(() => runs[0]?.id ?? "");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [rawDetailsOpen, setRawDetailsOpen] = useState(false);
  const [ruleDetailsOpen, setRuleDetailsOpen] = useState(false);
  const [doctorByLogPath, setDoctorByLogPath] = useState<Record<string, DoctorReport | null>>({});

  useEffect(() => {
    if (focusRunId && runs.some((r) => r.id === focusRunId)) {
      setSelectedId(focusRunId);
    }
  }, [focusRunId, runs]);

  useEffect(() => {
    if (runs.length === 0) {
      setSelectedId("");
    } else if (!runs.some((r) => r.id === selectedId)) {
      setSelectedId(runs[0].id);
    }
  }, [runs, selectedId]);

  const selected = runs.find((r) => r.id === selectedId) ?? runs[0] ?? null;
  const pw = selected ? computePortWatchFields(selected) : null;
  const selectedPm = selected ? getPresentMonCaptureState(selected) : null;
  const etwNeedsSetup = Boolean(presentMonStatus && !presentMonStatus.etw_ready);
  const selectedLogPath = selected?.log_path?.trim() || null;
  const selectedIsAbnormal = Boolean(
    selected &&
      pw &&
      (pw.crashes > 0 ||
        (selected.stability.exit_code != null && selected.stability.exit_code !== 0))
  );
  const selectedDoctor = selectedLogPath ? doctorByLogPath[selectedLogPath] ?? null : null;

  useEffect(() => {
    setRuleDetailsOpen(false);
  }, [selectedId]);

  useEffect(() => {
    if (!selectedIsAbnormal || !selectedLogPath) return;
    if (Object.prototype.hasOwnProperty.call(doctorByLogPath, selectedLogPath)) return;
    let cancelled = false;
    api
      .diagnoseLog(selectedLogPath)
      .then((report) => {
        if (!cancelled) {
          setDoctorByLogPath((prev) => ({ ...prev, [selectedLogPath]: report }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDoctorByLogPath((prev) => ({ ...prev, [selectedLogPath]: null }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedIsAbnormal, selectedLogPath, doctorByLogPath]);

  const copyRaw = async (key: string, value: string | null) => {
    if (!value || value === "N/A") return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const renderField = (
    key: string,
    label: string,
    displayValue: string,
    opts?: {
      copyValue?: string | null;
      mono?: boolean;
      badge?: { text: string; tone: "ok" | "warn" | "err" | "neutral" };
    }
  ) => {
    const isCopied = copiedKey === key;
    const rawToCopy = opts?.copyValue !== undefined ? opts.copyValue : displayValue;
    const canCopy = Boolean(rawToCopy && rawToCopy !== "N/A" && rawToCopy.trim().length > 0);
    return (
      <div key={key} className="lab-field-row">
        <span className="lab-field-label">{label}</span>
        <div className="lab-field-right">
          {opts?.badge && (
            <span
              className={`lab-badge ${
                opts.badge.tone === "neutral" ? "" : opts.badge.tone
              }`}
            >
              {opts.badge.tone === "ok" && <Check size={11} strokeWidth={2} />}
              {opts.badge.tone === "warn" && <AlertTriangle size={11} strokeWidth={2} />}
              <span>{opts.badge.text}</span>
            </span>
          )}
          <span className={`lab-field-value ${opts?.mono ? "mono" : ""}`}>{displayValue}</span>
          {opts?.copyValue !== null && (
            <button
              type="button"
              className="icon-btn lab-copy-btn"
              disabled={!canCopy}
              onClick={() => copyRaw(key, rawToCopy ?? null)}
              title={canCopy ? `Copy "${rawToCopy}"` : t("No value to copy")}
              aria-label={`Copy ${label}`}
            >
              {isCopied ? (
                <Check size={13} strokeWidth={1.75} style={{ color: "var(--ok)" }} />
              ) : (
                <Copy size={13} strokeWidth={1.5} />
              )}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="lab-shell">
      {/* Left Master Column: Recorded PortWatch Lab Runs */}
      <aside className="lab-list-pane">
        <div className="lab-list-head">
          <div>
            <h1 className="pane-title">{t("Lab Runs")}</h1>
            <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
              {runs.length} recorded
            </span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onRefreshRuns}
            title={t("Refresh Lab Runs")}
            aria-label={t("Refresh Lab Runs")}
          >
            <RefreshCw size={14} strokeWidth={1.5} />
          </button>
        </div>

        <div className="lab-list-scroll">
          {runs.length === 0 ? (
            <div style={{ padding: "18px 14px", fontSize: 12.5, color: "var(--text-secondary)" }}>
              {t("No PortWatch Lab runs recorded yet. Select the PortWatch Lab Report (or RT On) profile on Play and launch to automatically log PortWatch-ready values here.")}
            </div>
          ) : (
            runs.map((run) => {
              const isSelected = selected?.id === run.id;
              const isRt = run.preset === "portwatch-rt";
              const crashTotal =
                run.stability.dred_count +
                run.stability.device_removed_count +
                run.stability.fatal_error_count;
              return (
                <div
                  key={run.id}
                  role="button"
                  tabIndex={0}
                  className={`lab-run-item ${isSelected ? "active" : ""}`}
                  onClick={() => setSelectedId(run.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(run.id);
                    }
                  }}
                >
                  <div className="lab-run-top">
                    <span className="mono lab-run-ver">{run.settings_summary.minivi_version}</span>
                    <span className={`lab-badge ${isRt ? "warn" : ""}`}>
                      {run.settings_summary.ray_tracing === "HW-RT"
                        ? "HW-RT"
                        : run.settings_summary.ray_tracing === "SW-RT"
                        ? t("SW-RT")
                        : isRt
                        ? t("RT On")
                        : t("RT Off")}
                    </span>
                  </div>
                  <div className="lab-run-meta mono">
                    <span>{formatEpoch(run.started_at)}</span>
                    <span>
                      {run.performance.avg_fps != null
                        ? `${run.performance.avg_fps.toFixed(1)}${t(" fps")}`
                        : run.ended_at == null
                        ? t("Running")
                        : t("No FPS")}
                    </span>
                  </div>
                  <div className="lab-run-badges">
                    {crashTotal > 0 && (
                      <span className="lab-badge err mono">{crashTotal} {t("crash")}</span>
                    )}
                    {(() => {
                      const pm = getPresentMonCaptureState(run);
                      if (pm.isReady) {
                        return (
                          <span className="lab-badge ok">
                            <Check size={11} strokeWidth={1.75} />
                            <span>
                              {run.presentmon_csv_path?.toLowerCase().endsWith(".json")
                                ? t("CapFrameX JSON")
                                : t("PresentMon CSV")}
                            </span>
                          </span>
                        );
                      }
                      return (
                        <span className="lab-badge warn" title={pm.warningBadgeText}>
                          <AlertTriangle size={11} strokeWidth={2} />
                          <span>{pm.listBadgeText}</span>
                        </span>
                      );
                    })()}
                    {run.attachments.has_4k_evidence && (
                      <span className="lab-badge ok">
                        <Check size={11} strokeWidth={1.75} />
                        <span>{t("3840x2160 OK")}</span>
                      </span>
                    )}
                    {onViewRunCharts && run.log_path && (
                      <button
                        type="button"
                        className="lab-view-charts-pill"
                        title={t("Open interactive FPS, VRAM, RAM, and timing charts for this run")}
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewRunCharts(run.log_path!);
                        }}
                      >
                        <BarChart3 size={11} strokeWidth={1.75} />
                        <span>{t("View Charts")}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Detail Column: 1:1 PortWatch Lab Form Sheet */}
      <section className="lab-detail-pane">
        {etwNeedsSetup && (
          <div style={{ padding: "12px 18px 0" }}>
            <div
              className="notice-strip warn"
              style={{ justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 8, flex: 1, minWidth: 260 }}>
                <AlertTriangle
                  size={15}
                  strokeWidth={1.9}
                  style={{ color: "var(--warn)", flexShrink: 0, marginTop: 1 }}
                />
                <span style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                  <strong style={{ color: "var(--text-primary)" }}>
                    {t("Silent PresentMon capture isn't enabled yet.")}
                  </strong>{" "}
                  {t("One-time setup: adds your Windows user to Performance Log Users so Lab Runs auto-capture ≥ 300-frame CSVs cleanly without future Admin prompts.")}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ height: 27, padding: "0 11px", fontSize: 11.5, flexShrink: 0 }}
                onClick={onGrantPresentMonEtw}
              >
                {t("Enable Silent PresentMon Capture (one-time)")}
              </button>
            </div>
          </div>
        )}
        {!selected || !pw || !selectedPm ? (
          <div className="lab-empty-detail">
            <h2 style={{ margin: 0, fontSize: 16 }}>{t("PortWatch Lab Report Sheet")}</h2>
            <p
              style={{
                margin: "6px 0 0",
                maxWidth: 500,
                color: "var(--text-secondary)",
                fontSize: 13,
              }}
            >
              {t("Every launch using a PortWatch Lab preset records fields aligned 1:1 with portwatch-vi.xyz/lab/#report — including PresentMon (.csv) or CapFrameX (.json) captures, 1% Low FPS, VRAM & RAM in GB, and 4K evidence verification.")}
            </p>
          </div>
        ) : (
          <div className="lab-detail-inner">
            <div className="view-head">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <h2 className="view-title mono">{pw.version}</h2>
                  <span className={`lab-badge ${pw.rtOn ? "warn" : ""}`}>
                    {pw.rtOn ? t("RT On (Series X)") : t("RT Off")}
                  </span>
                  <span className={`lab-badge ${pw.allRulesOk ? "ok" : "err"}`}>
                    {pw.allRulesOk ? (
                      <>
                        <Check size={12} strokeWidth={1.75} />
                        <span>{t("1440p->4K Rule OK")}</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle size={12} strokeWidth={1.75} />
                        <span>{t("Rule Check Failed")}</span>
                      </>
                    )}
                  </span>
                  {selectedPm.isReady ? (
                    <span className="lab-badge ok">
                      <Check size={12} strokeWidth={1.75} />
                      <span>
                        {selected.presentmon_csv_path?.toLowerCase().endsWith(".json")
                          ? t("CapFrameX Ready (4x)")
                          : t("PresentMon Ready (4x)")}
                      </span>
                    </span>
                  ) : (
                    <span className="lab-badge warn" title={selectedPm.warningBadgeText}>
                      <AlertTriangle size={12} strokeWidth={2} />
                      <span>{selectedPm.warningBadgeText}</span>
                    </span>
                  )}
                  {selected.attachments.has_4k_evidence && (
                    <span className="lab-badge ok">
                      <Check size={12} strokeWidth={1.75} />
                      <span>{t("3840x2160 OK")}</span>
                    </span>
                  )}
                </div>
                <p className="view-sub mono">
                  Started {formatEpoch(selected.started_at)} ·{" "}
                  {pw.minutes != null ? `${pw.minutes} min` : t("N/A")} · Launcher v
                  {selected.launcher_version}
                </p>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onOpenExternalUrl(PORTWATCH_REPORT_URL)}
                  title={t("Open portwatch-vi.xyz/lab/#report in your browser")}
                >
                  <ExternalLink size={14} strokeWidth={1.75} />
                  <span>{t("Open PortWatch Lab")}</span>
                </button>
                {onViewRunCharts && selected.log_path && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onViewRunCharts(selected.log_path!)}
                    title={t("Open interactive Run Analytics & Time-Series Charts in the Logs tab")}
                  >
                    <BarChart3 size={14} strokeWidth={1.75} />
                    <span>{t("View Charts")}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    await onCopyObjectiveReport(selected.id);
                    setCopiedReport(true);
                    setTimeout(() => setCopiedReport(false), 2000);
                  }}
                >
                  {copiedReport ? (
                    <Check size={14} strokeWidth={1.75} />
                  ) : (
                    <Copy size={14} strokeWidth={1.5} />
                  )}
                  <span>{copiedReport ? t("Copied!") : t("Copy Report")}</span>
                </button>
                {(() => {
                  const rawKey = selected.log_path?.trim()
                    ? selected.log_path.split(/[\\/]/).pop()?.toLowerCase() ?? selected.id.toLowerCase()
                    : selected.id.toLowerCase();
                  const isSent =
                    uploadedLogKeys.has(rawKey) || uploadedLogKeys.has(selected.id.toLowerCase());
                  return (
                    <button
                      type="button"
                      className="btn"
                      disabled={isSent || sharingPerfLog}
                      onClick={() => onSharePerfLog(selected)}
                      title={
                        isSent
                          ? t("This run's anonymized log has already been shared")
                          : t("Send a redacted diagnostic log slice (max 190 KB, no usernames or paths) from this run to help improve MiniXS")
                      }
                    >
                      {isSent ? (
                        <>
                          <Check size={13} strokeWidth={1.75} style={{ color: "var(--ok)" }} />
                          <span>{t("Sent ✓")}</span>
                        </>
                      ) : (
                        <>
                          <Send size={13} strokeWidth={1.75} />
                          <span>{sharingPerfLog ? t("Sharing...") : t("Share Anonymized Log")}</span>
                        </>
                      )}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onRefreshRun(selected.id)}
                  title={t("Rescan log, PresentMon (.csv) / CapFrameX (.json) capture, and session screenshots")}
                  aria-label={t("Rescan run")}
                >
                  <RefreshCw size={14} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onDeleteRun(selected.id)}
                  title={t("Delete Lab run entry")}
                  aria-label={t("Delete Lab run")}
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {selectedIsAbnormal && selectedDoctor && (
              <section
                className="play-doctor-banner"
                role="alert"
                aria-label={t("Run crash diagnosis")}
                style={{ marginBottom: 12 }}
              >
                <div className="play-doctor-main">
                  <div className="play-doctor-head">
                    <Stethoscope size={15} strokeWidth={2} className="play-doctor-icon" />
                    <span className="play-doctor-code mono">{selectedDoctor.primary_code}</span>
                    <strong className="play-doctor-title">{selectedDoctor.title}</strong>
                  </div>
                  <p className="play-doctor-summary">{selectedDoctor.summary}</p>
                </div>
                <div className="play-doctor-actions">
                  {onOpenDoctorReport && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ height: 27, padding: "0 10px", fontSize: 11.5 }}
                      onClick={() => onOpenDoctorReport(selectedDoctor)}
                    >
                      <Stethoscope size={12} />
                      <span>{t("View Fix Steps")}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn"
                    style={{ height: 27, padding: "0 10px", fontSize: 11.5 }}
                    onClick={async () => {
                      await onCopyObjectiveReport(selected.id);
                      setCopiedReport(true);
                      setTimeout(() => setCopiedReport(false), 1800);
                    }}
                  >
                    {copiedReport ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedReport ? t("Copied!") : t("Copy Report")}</span>
                  </button>
                  {onExportReportZip && (
                    <button
                      type="button"
                      className="btn"
                      style={{ height: 27, padding: "0 10px", fontSize: 11.5 }}
                      onClick={onExportReportZip}
                    >
                      <FileArchive size={12} />
                      <span>{t("Export Sanitized Zip")}</span>
                    </button>
                  )}
                </div>
              </section>
            )}

            {!pw.allRulesOk && (
              <div className="lab-rule-friendly-box" role="status">
                <div className="lab-rule-friendly-head">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <AlertTriangle size={15} strokeWidth={1.9} style={{ color: "var(--warn)", flexShrink: 0 }} />
                    <strong style={{ fontSize: 12.5, color: "var(--text-primary)" }}>
                      {t("This run doesn't meet official PortWatch rules (totally fine for normal play)")}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ height: 24, padding: "0 8px", fontSize: 11.5, flexShrink: 0 }}
                    onClick={() => setRuleDetailsOpen((v) => !v)}
                  >
                    {ruleDetailsOpen ? t("Hide details") : t("Show reasons")}
                  </button>
                </div>
                {ruleDetailsOpen && (
                  <ul className="lab-rule-reasons">
                    {!pw.native1440 && (
                      <li>
                        {t("Resolution was {resolution} (official PortWatch runs require 2560x1440 -> 3840x2160).", {
                          resolution: selected.settings_summary.resolution,
                        })}
                      </li>
                    )}
                    {!pw.upscalerOk && (
                      <li>
                        {t("Upscaler was {upscaler} (official PortWatch runs require DLSS or FSR Quality).", {
                          upscaler: selected.settings_summary.upscaler,
                        })}
                      </li>
                    )}
                    {!pw.frameGenOk && (
                      <li>
                        {t("Frame Generation was {frameGen} (official PortWatch runs require Frame Generation Off).", {
                          frameGen: selected.settings_summary.frame_gen,
                        })}
                      </li>
                    )}
                  </ul>
                )}
              </div>
            )}

            {selected.presentmon_note && !selected.presentmon_csv_path && (
              <div className="notice-strip" style={{ justifyContent: "space-between", gap: 10 }}>
                <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  {selected.presentmon_note}
                </span>
                <button
                  type="button"
                  className="btn"
                  style={{ height: 24, padding: "0 9px", fontSize: 11.5, flexShrink: 0 }}
                  onClick={() => onAttachPresentmon(selected.id)}
                >
                  {t("Attach CSV / JSON")}
                </button>
              </div>
            )}

            <div className="lab-grid">
              {/* 1. Build & Version */}
              <section className="section-block">
                <h3 className="section-heading">{t("1 · What You Tested")}</h3>
                <div className="flat-list">
                  {renderField("build", t("Build"), "MiniXS", { copyValue: "MiniXS" })}
                  {renderField("version", t("Version (max 60 chars)"), pw.version, {
                    copyValue: pw.version,
                    mono: true,
                  })}
                  {renderField(
                    "pc",
                    t("PC (Rig reference)"),
                    `${selected.hardware.gpu} (${selected.hardware.vram_gb} GB) · ${selected.hardware.ram_gb}${t(" GB RAM")}`,
                    { copyValue: null }
                  )}
                  {renderField("driver", t("GPU Driver"), selected.hardware.driver ?? t("Unknown"), {
                    copyValue: selected.hardware.driver ?? null,
                    mono: true,
                  })}
                </div>
              </section>

              {/* 2. Settings Rule Verification */}
              <section className="section-block">
                <h3 className="section-heading">{t("2 · Settings Rule Verification")}</h3>
                <div className="flat-list">
                  {renderField(
                    "native1440",
                    t("1440p -> 4K (native1440)"),
                    pw.native1440 ? "2560x1440 -> 3840x2160" : selected.settings_summary.resolution,
                    {
                      copyValue: null,
                      mono: true,
                      badge: pw.native1440
                        ? { text: t("true"), tone: "ok" }
                        : { text: t("fails rule"), tone: "err" },
                    }
                  )}
                  {renderField("upscaler", t("Upscaler"), pw.upscalerLabel, {
                    copyValue: null,
                    badge: pw.upscalerOk
                      ? { text: pw.upscalerSlug, tone: "ok" }
                      : { text: t("none (fails)"), tone: "err" },
                  })}
                  {renderField(
                    "frameGen",
                    t("Frame Generation"),
                    pw.frameGenOk ? t("Off") : selected.settings_summary.frame_gen,
                    {
                      copyValue: null,
                      badge: pw.frameGenOk
                        ? { text: "none", tone: "ok" }
                        : { text: t("fails rule"), tone: "err" },
                    }
                  )}
                  {renderField(
                    "rt",
                    t("Ray Tracing (scored separately)"),
                    pw.rtOn ? t("On (As on Series X)") : t("Off"),
                    {
                      copyValue: null,
                      badge: { text: pw.rtOn ? t("on") : t("off"), tone: pw.rtOn ? "warn" : "neutral" },
                    }
                  )}
                </div>
              </section>

              {/* 3. Playtime & Stability */}
              <section className="section-block">
                <h3 className="section-heading">{t("3 · Playtime & Stability")}</h3>
                <div className="flat-list">
                  {renderField(
                    "minutes",
                    t("Time played (minutes)"),
                    pw.minutes != null ? `${pw.minutes} min` : t("N/A"),
                    {
                      copyValue: pw.minutes != null ? String(pw.minutes) : null,
                      mono: true,
                    }
                  )}
                  {renderField("crashes", t("Crashes"), String(pw.crashes), {
                    copyValue: String(pw.crashes),
                    mono: true,
                    badge:
                      pw.crashes === 0
                        ? { text: t("Clean"), tone: "ok" }
                        : { text: selected.stability.exit_status, tone: "err" },
                  })}
                  {renderField(
                    "reached",
                    t("How far it got (manual)"),
                    t("Select on PortWatch (none / loads / boots / menu / world / playable)"),
                    { copyValue: null }
                  )}
                </div>
              </section>

              {/* 4. Frame Rate & PresentMon (.csv) / CapFrameX (.json) Capture */}
              <section className="section-block">
                <div className="section-heading">
                  <span>{t("4 · Frame Rate (PresentMon / CapFrameX = 4x Weight)")}</span>
                  <span className="mono" style={{ fontWeight: 400 }}>
                    {selected.performance.source === "presentmon"
                      ? `${
                          selected.presentmon_csv_path?.toLowerCase().endsWith(".json")
                            ? "CapFrameX"
                            : "PresentMon"
                        } (${selected.performance.sample_count} frames)`
                      : selected.performance.source === "log"
                      ? t("Run Log ({count} windows)", { count: selected.performance.sample_count })
                      : t("None")}
                  </span>
                </div>
                <div className="flat-list">
                  {renderField(
                    "fps_avg",
                    t("Average (fps.avg)"),
                    pw.fpsAvg ? `${pw.fpsAvg}${t(" fps")}` : t("N/A"),
                    { copyValue: pw.fpsAvg, mono: true }
                  )}
                  {renderField(
                    "fps_low",
                    t("Lowest / 1% Low (fps.low)"),
                    pw.fpsLow ? `${pw.fpsLow}${t(" fps")}` : t("N/A"),
                    { copyValue: pw.fpsLow, mono: true }
                  )}
                  {renderField(
                    "fps_max",
                    t("Highest (fps.max)"),
                    pw.fpsMax ? `${pw.fpsMax}${t(" fps")}` : t("N/A"),
                    { copyValue: pw.fpsMax, mono: true }
                  )}
                  {(() => {
                    const fmtMmSs = (secs: number) => {
                      const t = Math.max(0, Math.round(secs));
                      const m = Math.floor(t / 60);
                      const s = t % 60;
                      return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
                    };
                    const iwSecs =
                      selected.attachments.presentmon_duration_secs ??
                      selected.performance.session_duration_secs;
                    const exclSecs =
                      selected.attachments.presentmon_excluded_duration_secs ??
                      (selected.performance.full_session_duration_secs != null && iwSecs != null
                        ? Math.max(0, selected.performance.full_session_duration_secs - iwSecs)
                        : null);
                    const exclFrames = selected.attachments.presentmon_excluded_frames ?? 0;
                    if (iwSecs == null) return null;
                    const summaryText =
                      (exclSecs != null && exclSecs > 0.5) || exclFrames > 0
                        ? t("In-world: {time} (excluded {time2} menus/loading · {frames} frames)", {
                            time: fmtMmSs(iwSecs),
                            time2: fmtMmSs(exclSecs ?? 0),
                            frames: exclFrames.toLocaleString(),
                          })
                        : t("In-world: {time} (draws >= 500)", { time: fmtMmSs(iwSecs) });
                    return renderField("in_world_filter", t("In-world capture"), summaryText, {
                      copyValue: null,
                      mono: true,
                      badge:
                        selected.attachments.presentmon_in_world_filtered || exclFrames > 0
                          ? { text: t("Menus excluded"), tone: "ok" }
                          : { text: t("draws >= 500"), tone: "neutral" },
                    });
                  })()}
                  <div className="lab-field-row" style={{ alignItems: "flex-start", gap: 8 }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <span className="lab-field-label">
                        {t("Frame-time capture (PresentMon .csv or CapFrameX .json)")}
                      </span>
                      <span
                        style={{
                          fontSize: 11.5,
                          color: selectedPm.isReady ? "var(--text-muted)" : "var(--warn)",
                        }}
                      >
                        {selectedPm.isReady
                          ? selected.attachments.presentmon_in_world_filtered
                            ? t("Ready ({duration}s · {frames} in-world frames · trimmed in-world CSV)", {
                                duration: selectedPm.durationSecs.toFixed(1),
                                frames: selectedPm.frames,
                              })
                            : t("Ready ({duration}s · {frames} in-world frames)", {
                                duration: selectedPm.durationSecs.toFixed(1),
                                frames: selectedPm.frames,
                              })
                          : selectedPm.warningBadgeText}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="btn"
                        style={{ height: 26, padding: "0 9px", fontSize: 11.5 }}
                        onClick={() => onRevealPresentmon(selected.presentmon_csv_path)}
                        title={
                          !selectedPm.isReady && selected.presentmon_csv_path
                            ? t("Incomplete CSV ({warning}) — open folder to inspect", { warning: selectedPm.warningBadgeText })
                            : selected.presentmon_csv_path
                            ? t("Open folder & highlight {path}", { path: selected.presentmon_csv_path })
                            : t("Open lab_runs folder")
                        }
                      >
                        <FolderOpen size={13} strokeWidth={1.5} />
                        <span>
                          {!selectedPm.isReady && selected.presentmon_csv_path
                            ? t("Inspect Folder (Incomplete)")
                            : t("Open Capture Folder")}
                        </span>
                      </button>
                      {selected.presentmon_csv_path && (
                        <button
                          type="button"
                          className="btn"
                          style={{ height: 26, padding: "0 9px", fontSize: 11.5 }}
                          disabled={!selectedPm.isReady}
                          onClick={() => {
                            if (!selectedPm.isReady) return;
                            copyRaw("csv_path", selected.presentmon_csv_path);
                          }}
                          title={
                            selectedPm.isReady
                              ? t("Copy full path to paste into PortWatch's Browse file dialog")
                              : `Export blocked: ${selectedPm.warningBadgeText}`
                          }
                        >
                          {copiedKey === "csv_path" ? (
                            <Check size={13} strokeWidth={1.75} style={{ color: "var(--ok)" }} />
                          ) : (
                            <Copy size={13} strokeWidth={1.5} />
                          )}
                          <span>
                            {!selectedPm.isReady
                              ? t("CSV Incomplete (<300 frames)")
                              : copiedKey === "csv_path"
                              ? t("Copied!")
                              : t("Copy File Path")}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ height: 26, padding: "0 8px", fontSize: 11.5 }}
                        onClick={() => onAttachPresentmon(selected.id)}
                        title={t("Attach a PresentMon (.csv) or CapFrameX (.json) capture file")}
                      >
                        <FileSpreadsheet size={13} strokeWidth={1.5} />
                        <span>{selected.presentmon_csv_path ? t("Change") : t("Attach CSV / JSON")}</span>
                      </button>
                    </div>
                  </div>
                  {!selectedPm.isReady && (
                    <div
                      className="notice-strip warn"
                      style={{
                        marginTop: 8,
                        justifyContent: "space-between",
                        gap: 10,
                        flexWrap: "wrap",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                          flex: 1,
                          minWidth: 220,
                        }}
                      >
                        <strong style={{ fontSize: 12 }}>{selectedPm.warningBadgeText}</strong>
                        <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                          {!isWindows
                            ? t("Frame capture is not available on Linux. Attach a PresentMon (.csv) or CapFrameX (.json) file instead.")
                            : etwNeedsSetup
                            ? t("Enable Silent Capture once (adds your Windows user to Performance Log Users via one UAC prompt — no Admin needed on future launches), or press F9 once you're loaded in-world to record 60s+") + "."
                            : t("Silent Capture is already enabled. Wait until you're loaded in-world, then press F9 (or let auto-capture run for 60s+) so PresentMon records ≥ 300 in-world frames.")}
                        </span>
                      </div>
                      {etwNeedsSetup && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ height: 26, padding: "0 10px", fontSize: 11.5, flexShrink: 0 }}
                          onClick={onGrantPresentMonEtw}
                        >
                          {t("Enable Silent Capture — No Admin Needed")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <p style={{ margin: "6px 0 0", fontSize: 11, color: "var(--text-muted)" }}>
                  {t("Supports PresentMon (.csv) and CapFrameX (.json). PortWatch validates every frame and rejects duplicate captures or recordings under 60s / with flat frame times.")}
                </p>
              </section>

              {/* 5. Memory (GB, 1 decimal place) */}
              <section className="section-block">
                <h3 className="section-heading">{t("5 · Memory (GB, 1 Decimal)")}</h3>
                <div className="flat-list">
                  {renderField(
                    "vram_used",
                    t("Video memory used (vramUsed)"),
                    pw.vramUsedGb ? `${pw.vramUsedGb} GB` : t("N/A"),
                    { copyValue: pw.vramUsedGb, mono: true }
                  )}
                  {renderField(
                    "vram_out",
                    t("Ran out of video memory (vramOut)"),
                    pw.vramOut ? t("Yes — hit limit / spilled to shared VRAM") : t("No"),
                    {
                      copyValue: null,
                      badge: pw.vramOut
                        ? { text: t("Check box"), tone: "warn" }
                        : { text: t("Leave unchecked"), tone: "ok" },
                    }
                  )}
                  {renderField(
                    "ram_used",
                    t("RAM used by the game (ramUsed)"),
                    pw.ramUsedGb ? `${pw.ramUsedGb} GB` : t("N/A"),
                    { copyValue: pw.ramUsedGb, mono: true }
                  )}
                  {renderField(
                    "ram_out",
                    t("RAM was full (ramOut)"),
                    pw.ramOut ? t("Yes — near system RAM ceiling") : t("No"),
                    {
                      copyValue: null,
                      badge: pw.ramOut
                        ? { text: t("Check box"), tone: "warn" }
                        : { text: t("Leave unchecked"), tone: "ok" },
                    }
                  )}
                </div>
              </section>

              {/* 6. Evidence Screenshots (#evidence) */}
              <section className="section-block">
                <div className="section-heading">
                  <span>{t("6 · Evidence Screenshot (+1 Evidence)")}</span>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: 11, fontWeight: 500 }}
                    onClick={onOpenScreenshotsFolder}
                  >
                    {t("Open Screenshots Folder")}
                  </button>
                </div>
                <p style={{ margin: "0 0 8px", fontSize: 11.5, color: "var(--text-secondary)" }}>
                  {t("Post a 3840×2160 screenshot (within ±3%) with the F3 overlay visible in #evidence on Fluxer, then copy the message link into PortWatch.")}
                </p>
                {selected.attachments.screenshots.length > 0 ? (
                  <div className="flat-list">
                    {selected.attachments.screenshots.map((shot) => (
                      <div key={shot.path} className="flat-row">
                        <span className="mono" style={{ fontSize: 12 }}>
                          {shot.name}
                        </span>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span
                            className="mono"
                            style={{ fontSize: 11.5, color: "var(--text-secondary)" }}
                          >
                            {shot.width}x{shot.height}
                          </span>
                          {shot.is_4k_evidence ? (
                            <span className="lab-badge ok">
                              <Check size={11} strokeWidth={1.75} />
                              <span>{t("3840x2160 OK")}</span>
                            </span>
                          ) : (
                            <span className="lab-badge warn">
                              <AlertTriangle size={11} strokeWidth={1.75} />
                              <span>{t("Not 4K")}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flat-list">
                    <div className="flat-row">
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {t("No screenshots captured during this session yet (press F12 in-world).")}
                      </span>
                    </div>
                  </div>
                )}
              </section>
            </div>

            {/* 7. Manual-Only Fields Reminder */}
            <div className="notice-strip">
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                <strong>{t("7 · Fill in manually on PortWatch Lab:")}</strong>{" "}
                <span className="mono">{t("reached")}</span> (Doesn&apos;t start → Playable),{" "}
                <span className="mono">{t("picture")}</span> (0–100% fidelity vs Series X),{" "}
                <span className="mono">{t("features")}</span> (Lighting, Shadows, Textures, Characters,
                Trees, Water, Sky, Reflections, RT, Vehicles, HUD), and{" "}
                <span className="mono">{t("note")}</span> (max 500 chars).
              </span>
            </div>

            {/* Collapsible Raw Runtime Diagnostics (GPU/CPU timings, MB memory, DRED) */}
            <section className="section-block">
              <button
                type="button"
                className="btn-ghost"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: 0,
                  fontSize: 12,
                  color: "var(--text-secondary)",
                }}
                onClick={() => setRawDetailsOpen((v) => !v)}
              >
                {rawDetailsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>{t("Detailed Runtime Telemetry (Frametime, Shared VRAM, Commit, DRED)")}</span>
              </button>
              {rawDetailsOpen && (
                <div className="flat-list" style={{ marginTop: 8 }}>
                  {renderField(
                    "avg_ft",
                    t("Avg Frametime"),
                    selected.performance.avg_frametime_ms != null
                      ? `${selected.performance.avg_frametime_ms.toFixed(2)} ms`
                      : t("N/A"),
                    { copyValue: null, mono: true }
                  )}
                  {renderField(
                    "gpu_busy",
                    t("GPU Busy / CPU Submit / Copy Back"),
                    `${selected.performance.gpu_busy_ms?.toFixed(2) ?? t("N/A")} ms · ${
                      selected.performance.cpu_submit_ms?.toFixed(2) ?? t("N/A")
                    } ms · ${selected.performance.copy_back_ms?.toFixed(2) ?? t("N/A")} ms`,
                    { copyValue: null, mono: true }
                  )}
                  {renderField(
                    "avg_draws",
                    t("Avg Draws / Frame"),
                    fmtInt(selected.performance.avg_draws_per_frame),
                    { copyValue: null, mono: true }
                  )}
                  {renderField(
                    "raw_vram",
                    t("Dedicated VRAM / DXGI Budget / Shared VRAM"),
                    `${fmtInt(selected.memory.peak_dedicated_vram_mb, " MB")} / ${fmtInt(
                      selected.memory.min_dxgi_budget_mb,
                      " MB"
                    )} / ${fmtInt(selected.memory.peak_shared_vram_mb, " MB")}`,
                    { copyValue: null, mono: true }
                  )}
                  {renderField(
                    "raw_ram",
                    t("Working Set / Private Commit (Peak)"),
                    `${fmtInt(selected.memory.peak_working_set_mb, " MB")} / ${fmtInt(
                      selected.memory.peak_private_commit_mb,
                      " MB"
                    )}`,
                    { copyValue: null, mono: true }
                  )}
                  {renderField(
                    "raw_dred",
                    t("DRED / Device Removed / Fatal Lines"),
                    `${selected.stability.dred_count} / ${selected.stability.device_removed_count} / ${selected.stability.fatal_error_count}`,
                    { copyValue: null, mono: true }
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </section>
    </div>
  );
}
