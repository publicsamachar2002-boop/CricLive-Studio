import React from 'react';
import type { InningsSummary, Match, Team } from '../shared/types.ts';
import { computeInningsSummary } from '../shared/scoringEngine.ts';

interface AnalyticsChartsProps {
  match: Match;
  teamsById: Record<string, Team>;
  activeSummary: InningsSummary;
}

export const AnalyticsCharts: React.FC<AnalyticsChartsProps> = ({
  match,
  teamsById,
  activeSummary,
}) => {
  const summaries = match.innings.map((_, idx) =>
    computeInningsSummary(match, idx, teamsById)
  );
  const inn1 = summaries[0];
  const inn2 = summaries[1];
  const maxOvers = Math.max(
    match.oversPerInnings,
    inn1?.overSummaries.length ?? 0,
    inn2?.overSummaries.length ?? 0,
    1
  );
  const maxRuns = Math.max(
    inn1?.totalRuns ?? 0,
    inn2?.totalRuns ?? 0,
    12
  );

  // SVG dimensions for Run-Rate Worm
  const W = 520;
  const H = 200;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (overIdx: number) => padL + (overIdx / maxOvers) * plotW;
  const toY = (runs: number) => padT + plotH - (runs / maxRuns) * plotH;

  const buildPath = (s: InningsSummary | undefined) => {
    if (!s || s.overSummaries.length === 0) return '';
    const pts = [`M ${toX(0)} ${toY(0)}`];
    for (const o of s.overSummaries) {
      pts.push(`L ${toX(o.overNumber)} ${toY(o.cumulativeRuns)}`);
    }
    return pts.join(' ');
  };

  const t1 = inn1 ? teamsById[inn1.battingTeamId] : undefined;
  const t2 = inn2 ? teamsById[inn2.battingTeamId] : undefined;

  // Manhattan max
  const manhattanOvers = activeSummary.overSummaries;
  const maxOverRuns = Math.max(
    ...manhattanOvers.map((o) => o.runs),
    10
  );

  // Boundary tally
  const { fours, sixes, dots, singles, doubles, triples } = activeSummary.boundaries;
  const bTotal = Math.max(1, fours + sixes + dots + singles + doubles + triples);

  return (
    <div className="space-y-5">
      {/* Run-Rate Worm & Innings Comparison */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Run-Rate Worm</h3>
            <p className="text-xs text-[#8E9AAF]">Cumulative runs by over across innings</p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            {inn1 && (
              <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" />
                {t1?.shortName ?? 'INN1'} ({inn1.totalRuns}/{inn1.wickets})
              </span>
            )}
            {inn2 && (
              <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#22C55E]" />
                {t2?.shortName ?? 'INN2'} ({inn2.totalRuns}/{inn2.wickets})
              </span>
            )}
          </div>
        </div>

        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible">
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const val = Math.round(maxRuns * t);
            const y = toY(val);
            return (
              <g key={t}>
                <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                <text x={padL - 8} y={y + 4} textAnchor="end" fill="#64748B" fontSize="10" fontFamily="JetBrains Mono">
                  {val}
                </text>
              </g>
            );
          })}
          {Array.from({ length: maxOvers + 1 }, (_, i) => i).map((ov) => (
            <text
              key={ov}
              x={toX(ov)}
              y={H - 8}
              textAnchor="middle"
              fill="#64748B"
              fontSize="10"
              fontFamily="JetBrains Mono"
            >
              {ov}
            </text>
          ))}
          {inn1 && (
            <>
              <path d={buildPath(inn1)} fill="none" stroke="#F59E0B" strokeWidth="2.5" strokeLinejoin="round" />
              {inn1.overSummaries.map((o) => (
                <g key={`i1-${o.overNumber}`}>
                  <circle cx={toX(o.overNumber)} cy={toY(o.cumulativeRuns)} r="3.2" fill="#F59E0B" />
                  {o.wickets > 0 && (
                    <circle cx={toX(o.overNumber)} cy={toY(o.cumulativeRuns)} r="6" fill="none" stroke="#EF4444" strokeWidth="2" />
                  )}
                </g>
              ))}
            </>
          )}
          {inn2 && (
            <>
              <path d={buildPath(inn2)} fill="none" stroke="#22C55E" strokeWidth="2.5" strokeLinejoin="round" />
              {inn2.overSummaries.map((o) => (
                <g key={`i2-${o.overNumber}`}>
                  <circle cx={toX(o.overNumber)} cy={toY(o.cumulativeRuns)} r="3.2" fill="#22C55E" />
                  {o.wickets > 0 && (
                    <circle cx={toX(o.overNumber)} cy={toY(o.cumulativeRuns)} r="6" fill="none" stroke="#EF4444" strokeWidth="2" />
                  )}
                </g>
              ))}
            </>
          )}
        </svg>
      </div>

      {/* Manhattan & Boundary Tally Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Manhattan Over-by-Over */}
        <div className="rounded-2xl bg-[#121720] border border-white/10 p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Runs per Over</h3>
              <p className="text-xs text-[#8E9AAF]">Current innings breakdown · Red ring = wicket</p>
            </div>
            <span className="text-xs font-mono-num text-[#CBD5E1]">CRR {activeSummary.runRate.toFixed(2)}</span>
          </div>
          {manhattanOvers.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B]">Score balls to populate over chart.</div>
          ) : (
            <div className="flex items-end gap-2 h-36 pt-6 px-1">
              {manhattanOvers.map((ov) => {
                const pct = Math.max(8, Math.round((ov.runs / maxOverRuns) * 100));
                return (
                  <div key={ov.overNumber} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    <div className="text-[10px] font-mono-num text-[#CBD5E1] font-semibold">
                      {ov.runs}
                      {ov.wickets > 0 ? 'W' : ''}
                    </div>
                    <div
                      className={`w-full max-w-[34px] rounded-t-md transition-all ${ov.wickets > 0 ? 'bg-[#DC2626]' : 'bg-[#16A34A]'}`}
                      style={{ height: `${pct}%` }}
                    />
                    <div className="text-[10px] font-mono-num text-[#64748B]">{ov.overNumber}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Boundary Tally & Innings Comparison */}
        <div className="rounded-2xl bg-[#121720] border border-white/10 p-4 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Scoring Distribution</h3>
            <p className="text-xs text-[#8E9AAF]">Boundaries, rotation, and dot balls</p>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-[#19212E] p-3">
              <div className="text-[11px] text-[#8E9AAF]">Fours</div>
              <div className="text-2xl font-display font-bold text-[#22C55E] font-mono-num mt-0.5">{fours}</div>
              <div className="text-[10px] text-[#64748B] font-mono-num">{fours * 4} runs</div>
            </div>
            <div className="rounded-xl bg-[#19212E] p-3">
              <div className="text-[11px] text-[#8E9AAF]">Sixes</div>
              <div className="text-2xl font-display font-bold text-[#F59E0B] font-mono-num mt-0.5">{sixes}</div>
              <div className="text-[10px] text-[#64748B] font-mono-num">{sixes * 6} runs</div>
            </div>
            <div className="rounded-xl bg-[#19212E] p-3">
              <div className="text-[11px] text-[#8E9AAF]">Dot Balls</div>
              <div className="text-2xl font-display font-bold text-white font-mono-num mt-0.5">{dots}</div>
              <div className="text-[10px] text-[#64748B] font-mono-num">{Math.round((dots / bTotal) * 100)}%</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="h-3 w-full rounded-full overflow-hidden flex bg-[#19212E]">
              <div className="bg-[#475569]" style={{ width: `${(dots / bTotal) * 100}%` }} title={`Dots: ${dots}`} />
              <div className="bg-[#38BDF8]" style={{ width: `${((singles + doubles + triples) / bTotal) * 100}%` }} title="1s/2s/3s" />
              <div className="bg-[#16A34A]" style={{ width: `${(fours / bTotal) * 100}%` }} title={`Fours: ${fours}`} />
              <div className="bg-[#F59E0B]" style={{ width: `${(sixes / bTotal) * 100}%` }} title={`Sixes: ${sixes}`} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E9AAF] font-mono-num">
              <span>Dots {dots}</span>
              <span>1s/2s/3s {singles + doubles + triples}</span>
              <span>Extras {activeSummary.extrasTotal}</span>
            </div>
          </div>

          {inn1 && inn2 && (
            <div className="pt-3 border-t border-white/10 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[#8E9AAF]">{t1?.shortName} · 1st Inn</div>
                <div className="font-mono-num font-bold text-white mt-0.5">
                  {inn1.totalRuns}/{inn1.wickets} ({inn1.oversDisplay}) · RR {inn1.runRate.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[#8E9AAF]">{t2?.shortName} · 2nd Inn</div>
                <div className="font-mono-num font-bold text-white mt-0.5">
                  {inn2.totalRuns}/{inn2.wickets} ({inn2.oversDisplay}) · RR {inn2.runRate.toFixed(2)}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
