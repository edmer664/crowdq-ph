import { useMemo, useState } from "react";
import { BarChart3, Clock } from "lucide-react";
import {
  buildContiguousSegments,
  computeChartHourRange,
  DAY_OF_WEEK_FULL_LABELS,
  DAY_OF_WEEK_LABELS,
  formatHourLabel,
  formatHourRangeLabel,
  getPhtTimeParts,
  resolveCurrentSlotInsight,
  selectBusiestHour,
  STATUS_BUSYNESS_SCORE,
} from "@/domain/peak-hours";
import {
  QUEUE_STATUS_META,
  type PeakHourPoint,
  type PeakHoursProfile,
  type ResolvedQueueStatus,
} from "@/domain/types";
import { StatusPill } from "./visual-cues";

interface PeakHoursCardProps {
  peakHours?: PeakHoursProfile;
  resolvedStatus: ResolvedQueueStatus;
  nowMs: number;
}

interface PeakHoursSparklineProps {
  peakHours: PeakHoursProfile;
  nowMs: number;
}

type DaySelection = "all" | number;

const CHART_WIDTH = 600;
const CHART_HEIGHT = 200;
const PAD_LEFT = 58;
const PAD_RIGHT = 16;
const PAD_TOP = 18;
const PAD_BOTTOM = 30;
const PLOT_WIDTH = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
const BASE_Y = PAD_TOP + PLOT_HEIGHT;

const Y_TICKS: ReadonlyArray<{ label: string; score: number }> = [
  { label: "Short", score: STATUS_BUSYNESS_SCORE.short },
  { label: "Moderate", score: STATUS_BUSYNESS_SCORE.moderate },
  { label: "Long", score: STATUS_BUSYNESS_SCORE.long },
  { label: "Cut-off", score: STATUS_BUSYNESS_SCORE.cutoff },
];

function pluralizeReports(count: number): string {
  return `${count} past report${count === 1 ? "" : "s"}`;
}

function buildSegmentPaths(
  segment: readonly PeakHourPoint[],
  xForHour: (hour: number) => number,
  yForScore: (score: number) => number,
): { linePath: string; areaPath: string } {
  const coords = segment.map((point) => ({
    x: xForHour(point.hour),
    y: yForScore(point.busynessScore),
  }));

  const linePath = coords
    .map(
      (pt, index) =>
        `${index === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`,
    )
    .join(" ");

  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${BASE_Y.toFixed(1)} L ${first.x.toFixed(1)} ${BASE_Y.toFixed(1)} Z`;

  return { linePath, areaPath };
}

export function PeakHoursCard({
  peakHours,
  resolvedStatus,
  nowMs,
}: PeakHoursCardProps) {
  const { dayOfWeek: currentDay, hour: currentHour } = getPhtTimeParts(nowMs);
  const totalSampleCount = peakHours?.totalSampleCount ?? 0;
  const todayHasData = Boolean(
    peakHours && (peakHours.byDayOfWeek[String(currentDay)]?.length ?? 0) > 0,
  );

  const [selectedDay, setSelectedDay] = useState<DaySelection>(
    todayHasData ? currentDay : "all",
  );
  const [focusedHour, setFocusedHour] = useState<number | null>(null);

  const activePoints = useMemo<PeakHourPoint[]>(() => {
    if (!peakHours || totalSampleCount === 0) {
      return [];
    }
    if (selectedDay === "all") {
      return peakHours.allDays;
    }
    return peakHours.byDayOfWeek[String(selectedDay)] ?? [];
  }, [peakHours, selectedDay, totalSampleCount]);

  const currentInsight = useMemo(() => {
    if (!peakHours || totalSampleCount === 0) {
      return null;
    }
    return resolveCurrentSlotInsight(peakHours, nowMs);
  }, [peakHours, totalSampleCount, nowMs]);

  const { startHour, endHour } = useMemo(
    () =>
      computeChartHourRange(
        activePoints,
        selectedDay === "all" || selectedDay === currentDay
          ? currentHour
          : undefined,
      ),
    [activePoints, selectedDay, currentDay, currentHour],
  );

  const segments = useMemo(
    () => buildContiguousSegments(activePoints),
    [activePoints],
  );

  const pointByHour = useMemo(() => {
    const map = new Map<number, PeakHourPoint>();
    for (const point of activePoints) {
      map.set(point.hour, point);
    }
    return map;
  }, [activePoints]);

  const busiestInView = useMemo(
    () => selectBusiestHour(activePoints),
    [activePoints],
  );

  const totalSpan = Math.max(1, endHour - startHour);
  const xForHour = (hour: number) =>
    PAD_LEFT + ((hour - startHour) / totalSpan) * PLOT_WIDTH;
  const yForScore = (score: number) =>
    BASE_Y - (Math.max(0, Math.min(100, score)) / 100) * PLOT_HEIGHT;

  const isViewingToday = selectedDay === "all" || selectedDay === currentDay;
  const inspectedHour =
    focusedHour !== null
      ? focusedHour
      : isViewingToday
        ? currentHour
        : (busiestInView?.hour ?? null);
  const inspectedPoint =
    inspectedHour !== null ? (pointByHour.get(inspectedHour) ?? null) : null;

  const hoursList = useMemo(() => {
    const list: number[] = [];
    for (let h = startHour; h <= endHour; h += 1) {
      list.push(h);
    }
    return list;
  }, [startHour, endHour]);

  const xLabelStep = hoursList.length > 16 ? 4 : hoursList.length > 10 ? 3 : 2;
  const slotWidth = PLOT_WIDTH / Math.max(1, hoursList.length - 1);

  function renderInsightText(): string {
    if (!peakHours || !currentInsight) {
      return "No peak hours data available yet.";
    }
    const hourText = formatHourLabel(currentInsight.hour);
    const dayText = DAY_OF_WEEK_FULL_LABELS[currentInsight.dayOfWeek];
    const isQuietNow = resolvedStatus === "no_recent";

    if (
      currentInsight.scope === "day_and_hour" &&
      currentInsight.typicalStatus
    ) {
      const statusText = QUEUE_STATUS_META[currentInsight.typicalStatus].label;
      return isQuietNow
        ? `No live reports right now. On ${dayText}s around ${hourText}, past reports usually show ${statusText} (${pluralizeReports(currentInsight.sampleCount)}).`
        : `Past ${dayText}s around ${hourText} usually show ${statusText} (${pluralizeReports(currentInsight.sampleCount)}).`;
    }

    if (
      currentInsight.scope === "all_days_hour" &&
      currentInsight.typicalStatus
    ) {
      const statusText = QUEUE_STATUS_META[currentInsight.typicalStatus].label;
      return isQuietNow
        ? `No live reports right now. Around ${hourText} across all days, past reports usually show ${statusText} (${pluralizeReports(currentInsight.sampleCount)}).`
        : `Past reports around ${hourText} usually show ${statusText} (${pluralizeReports(currentInsight.sampleCount)}).`;
    }

    if (peakHours.busiestHour) {
      const peakLabel = formatHourLabel(peakHours.busiestHour.hour);
      return isQuietNow
        ? `No live reports right now, and no past data for ${hourText} yet. Busiest recorded time is around ${peakLabel}.`
        : `No past data for ${hourText} yet. Busiest recorded time is around ${peakLabel}.`;
    }

    return `No past data available for ${hourText} yet.`;
  }

  return (
    <section className="peak-card" aria-label="Peak hours from past reports">
      <div className="peak-card-head">
        <div>
          <h2 className="peak-card-title">Peak Hours</h2>
          <p className="peak-card-sub">
            {totalSampleCount > 0
              ? `Derived from ${pluralizeReports(totalSampleCount)} over the last ${peakHours?.windowDays ?? 30} days`
              : "Derived only from real past reports"}
          </p>
        </div>
        {totalSampleCount > 0 && busiestInView && (
          <span className="peak-badge num">
            Peak: {formatHourLabel(busiestInView.hour)}
          </span>
        )}
      </div>

      {totalSampleCount === 0 ? (
        <div className="peak-empty-state">
          <span className="peak-empty-icon" aria-hidden="true">
            <BarChart3 size={18} />
          </span>
          <p className="peak-empty-title">No peak hours data available yet</p>
          <p className="peak-empty-desc">
            We do not guess busy times. As people share queue updates here, this
            graph will fill in automatically from past reports.
          </p>
        </div>
      ) : (
        <>
          <div
            className={`peak-insight-banner ${resolvedStatus === "no_recent" ? "peak-insight-fallback" : ""}`}
          >
            <Clock size={14} className="peak-insight-icon" aria-hidden="true" />
            <span>{renderInsightText()}</span>
          </div>

          <div
            className="peak-day-tabs"
            role="tablist"
            aria-label="Filter peak hours by day of week"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedDay === "all"}
              className={`peak-day-pill ${selectedDay === "all" ? "active" : ""}`}
              onClick={() => {
                setSelectedDay("all");
                setFocusedHour(null);
              }}
            >
              All days
            </button>
            {DAY_OF_WEEK_LABELS.map((label, dayIndex) => {
              const hasDayData =
                (peakHours?.byDayOfWeek[String(dayIndex)]?.length ?? 0) > 0;
              const isSelected = selectedDay === dayIndex;
              const isToday = dayIndex === currentDay;
              return (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`peak-day-pill ${isSelected ? "active" : ""} ${!hasDayData ? "no-data" : ""}`}
                  onClick={() => {
                    setSelectedDay(dayIndex);
                    setFocusedHour(null);
                  }}
                >
                  <span>{isToday ? `${label} (Today)` : label}</span>
                  {hasDayData && (
                    <span className="peak-day-dot" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {activePoints.length === 0 ? (
            <div className="peak-empty-state peak-empty-compact">
              <p className="peak-empty-title">
                No data available yet for{" "}
                {typeof selectedDay === "number"
                  ? `${DAY_OF_WEEK_FULL_LABELS[selectedDay]}s`
                  : "this selection"}
              </p>
              <p className="peak-empty-desc">
                Select All days or another day with a dot to view recorded peak
                hours.
              </p>
            </div>
          ) : (
            <>
              <div className="peak-readout" aria-live="polite">
                {inspectedHour !== null ? (
                  <>
                    <span className="peak-readout-time num">
                      {formatHourRangeLabel(inspectedHour)}
                      {isViewingToday && inspectedHour === currentHour
                        ? " (Now)"
                        : ""}
                    </span>
                    {inspectedPoint ? (
                      <span className="peak-readout-data">
                        <StatusPill status={inspectedPoint.typicalStatus} />
                        <span className="peak-readout-count num">
                          {pluralizeReports(inspectedPoint.sampleCount)}
                        </span>
                      </span>
                    ) : (
                      <span className="peak-readout-empty">
                        No data available yet for this hour
                      </span>
                    )}
                  </>
                ) : (
                  <span className="peak-readout-empty">
                    Hover or tap any hour to inspect past reports
                  </span>
                )}
              </div>

              <div className="peak-chart-wrap">
                <svg
                  viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                  className="peak-chart-svg"
                  role="img"
                  aria-label={`Area line graph of recorded queue busyness by hour for ${
                    selectedDay === "all"
                      ? "all days"
                      : `${DAY_OF_WEEK_FULL_LABELS[selectedDay]}s`
                  }`}
                  onMouseLeave={() => setFocusedHour(null)}
                >
                  {Y_TICKS.map((tick) => {
                    const y = yForScore(tick.score);
                    return (
                      <g key={tick.label}>
                        <line
                          x1={PAD_LEFT}
                          x2={CHART_WIDTH - PAD_RIGHT}
                          y1={y}
                          y2={y}
                          className="peak-grid-line"
                        />
                        <text
                          x={PAD_LEFT - 8}
                          y={y + 3.5}
                          textAnchor="end"
                          className="peak-axis-label"
                        >
                          {tick.label}
                        </text>
                      </g>
                    );
                  })}

                  <line
                    x1={PAD_LEFT}
                    x2={CHART_WIDTH - PAD_RIGHT}
                    y1={BASE_Y}
                    y2={BASE_Y}
                    className="peak-axis-base"
                  />

                  {isViewingToday &&
                    currentHour >= startHour &&
                    currentHour <= endHour && (
                      <g>
                        <line
                          x1={xForHour(currentHour)}
                          x2={xForHour(currentHour)}
                          y1={PAD_TOP}
                          y2={BASE_Y}
                          className="peak-now-line"
                        />
                        <text
                          x={xForHour(currentHour)}
                          y={PAD_TOP - 5}
                          textAnchor="middle"
                          className="peak-now-label"
                        >
                          Now
                        </text>
                      </g>
                    )}

                  {segments.map((segment) => {
                    if (segment.length === 1) {
                      const pt = segment[0];
                      const cx = xForHour(pt.hour);
                      const cy = yForScore(pt.busynessScore);
                      const barHalf = Math.min(10, slotWidth * 0.28);
                      return (
                        <g key={`seg-${pt.hour}`}>
                          <rect
                            x={cx - barHalf}
                            y={cy}
                            width={barHalf * 2}
                            height={Math.max(0, BASE_Y - cy)}
                            rx={3}
                            className="peak-area-fill"
                          />
                          <line
                            x1={cx}
                            x2={cx}
                            y1={cy}
                            y2={BASE_Y}
                            className="peak-single-stem"
                          />
                        </g>
                      );
                    }
                    const { linePath, areaPath } = buildSegmentPaths(
                      segment,
                      xForHour,
                      yForScore,
                    );
                    return (
                      <g key={`seg-${segment[0].hour}`}>
                        <path d={areaPath} className="peak-area-fill" />
                        <path d={linePath} className="peak-area-stroke" />
                      </g>
                    );
                  })}

                  {activePoints.map((point) => {
                    const cx = xForHour(point.hour);
                    const cy = yForScore(point.busynessScore);
                    const isInspected = inspectedHour === point.hour;
                    return (
                      <circle
                        key={`pt-${point.hour}`}
                        cx={cx}
                        cy={cy}
                        r={isInspected ? 5.5 : 3.5}
                        className={`peak-point-dot peak-point-${point.typicalStatus} ${isInspected ? "active" : ""}`}
                      />
                    );
                  })}

                  {hoursList.map((hour, index) => {
                    const x = xForHour(hour);
                    const showTick =
                      index === 0 ||
                      index === hoursList.length - 1 ||
                      index % xLabelStep === 0;
                    const hitX = Math.max(PAD_LEFT, x - slotWidth / 2);
                    const hitRight = Math.min(
                      CHART_WIDTH - PAD_RIGHT,
                      x + slotWidth / 2,
                    );
                    const hitW = Math.max(8, hitRight - hitX);
                    const pt = pointByHour.get(hour);
                    const ariaText = pt
                      ? `${formatHourRangeLabel(hour)}: typically ${QUEUE_STATUS_META[pt.typicalStatus].label} from ${pluralizeReports(pt.sampleCount)}`
                      : `${formatHourRangeLabel(hour)}: no data available yet`;
                    return (
                      <g key={`hour-${hour}`}>
                        {showTick && (
                          <text
                            x={x}
                            y={CHART_HEIGHT - 8}
                            textAnchor="middle"
                            className="peak-axis-label num"
                          >
                            {formatHourLabel(hour)}
                          </text>
                        )}
                        <rect
                          x={hitX}
                          y={PAD_TOP}
                          width={hitW}
                          height={PLOT_HEIGHT}
                          fill="transparent"
                          tabIndex={0}
                          role="button"
                          aria-label={ariaText}
                          className="peak-hit-target"
                          onMouseEnter={() => setFocusedHour(hour)}
                          onFocus={() => setFocusedHour(hour)}
                          onClick={() => setFocusedHour(hour)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setFocusedHour(hour);
                            }
                          }}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>

              <p className="peak-footnote">
                Hours with no past reports are left blank. CrowdQ never guesses
                or fills in missing time slots.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

export function PeakHoursSparkline({
  peakHours,
  nowMs,
}: PeakHoursSparklineProps) {
  if (peakHours.totalSampleCount === 0) {
    return null;
  }

  const insight = resolveCurrentSlotInsight(peakHours, nowMs);
  const { dayOfWeek: currentDay, hour: currentHour } = getPhtTimeParts(nowMs);
  const dayPoints = peakHours.byDayOfWeek[String(currentDay)] ?? [];
  const series = dayPoints.length > 0 ? dayPoints : peakHours.allDays;
  const { startHour, endHour } = computeChartHourRange(series, currentHour);
  const segments = buildContiguousSegments(series);

  const width = 104;
  const height = 28;
  const padX = 4;
  const padY = 4;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const baseY = padY + plotH;
  const span = Math.max(1, endHour - startHour);

  const xAt = (hour: number) => padX + ((hour - startHour) / span) * plotW;
  const yAt = (score: number) =>
    baseY - (Math.max(0, Math.min(100, score)) / 100) * plotH;

  let summaryText: string;
  if (insight.scope === "day_and_hour" && insight.typicalStatus) {
    summaryText = `Past ${DAY_OF_WEEK_LABELS[insight.dayOfWeek]}s at ${formatHourLabel(insight.hour)}: usually ${QUEUE_STATUS_META[insight.typicalStatus].shortLabel}`;
  } else if (insight.scope === "all_days_hour" && insight.typicalStatus) {
    summaryText = `Usually ${QUEUE_STATUS_META[insight.typicalStatus].shortLabel} around ${formatHourLabel(insight.hour)} (past data)`;
  } else if (peakHours.busiestHour) {
    summaryText = `No past data for ${formatHourLabel(insight.hour)} yet · Peak around ${formatHourLabel(peakHours.busiestHour.hour)}`;
  } else {
    summaryText = "No past data for this hour yet";
  }

  return (
    <div className="card-peak-strip">
      <div className="card-peak-copy">
        <span className="card-peak-label">{summaryText}</span>
        <span className="card-peak-meta num">
          {pluralizeReports(
            insight.sampleCount > 0
              ? insight.sampleCount
              : peakHours.totalSampleCount,
          )}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="card-peak-svg"
        aria-hidden="true"
      >
        <line
          x1={padX}
          x2={width - padX}
          y1={baseY}
          y2={baseY}
          className="peak-axis-base"
        />
        {currentHour >= startHour && currentHour <= endHour && (
          <line
            x1={xAt(currentHour)}
            x2={xAt(currentHour)}
            y1={padY}
            y2={baseY}
            className="peak-now-line"
          />
        )}
        {segments.map((segment) => {
          if (segment.length === 1) {
            const pt = segment[0];
            const cx = xAt(pt.hour);
            const cy = yAt(pt.busynessScore);
            return (
              <g key={`sp-${pt.hour}`}>
                <line
                  x1={cx}
                  x2={cx}
                  y1={cy}
                  y2={baseY}
                  className="peak-single-stem"
                />
                <circle cx={cx} cy={cy} r={2.2} className="peak-spark-dot" />
              </g>
            );
          }
          const linePath = segment
            .map(
              (pt, idx) =>
                `${idx === 0 ? "M" : "L"} ${xAt(pt.hour).toFixed(1)} ${yAt(pt.busynessScore).toFixed(1)}`,
            )
            .join(" ");
          const firstX = xAt(segment[0].hour).toFixed(1);
          const lastX = xAt(segment[segment.length - 1].hour).toFixed(1);
          const areaPath = `${linePath} L ${lastX} ${baseY.toFixed(1)} L ${firstX} ${baseY.toFixed(1)} Z`;
          return (
            <g key={`sp-${segment[0].hour}`}>
              <path d={areaPath} className="peak-area-fill" />
              <path d={linePath} className="peak-spark-stroke" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
