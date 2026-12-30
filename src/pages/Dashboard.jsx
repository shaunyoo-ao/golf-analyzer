import { useState } from 'react';
import { useData } from '../context/DataContext';
import { golfExperienceMonths } from '../utils/dateHelpers';
import { handicapIndex as computeHandicapIndex } from '../utils/handicap';
import Card from '../components/ui/Card';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import UpcomingRoundSlot from '../components/upcoming/UpcomingRoundSlot';
import UpcomingRoundModal from '../components/upcoming/UpcomingRoundModal';

function mean(arr) {
  const v = arr.filter((x) => x != null && !isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// values: oldest → newest
function trend(values, higherIsBetter) {
  if (values.length < 6) return null;
  const mid = Math.floor(values.length / 2);
  const o = mean(values.slice(0, mid));
  const r = mean(values.slice(mid));
  if (r == null || o == null || Math.abs(r - o) < 0.3) return null;
  return higherIsBetter ? r > o : r < o;
}

function StatCard({ label, value, trendVal, onClick }) {
  return (
    <div
      className="glass-card !p-3 !rounded-2xl flex flex-col items-center min-w-0 gap-0.5"
      onClick={onClick}
      style={onClick ? { cursor: 'pointer', WebkitTapHighlightColor: 'transparent' } : {}}
    >
      <span className="text-xl font-black leading-tight" style={{ color: 'var(--text-primary)' }}>
        {value ?? '—'}
      </span>
      <span className="text-[10px] text-center leading-tight" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </span>
      {trendVal != null && (
        <span className={`text-xs leading-none ${trendVal ? 'text-green-400' : 'text-red-400'}`}>
          {trendVal ? '↗' : '↘'}
        </span>
      )}
    </div>
  );
}

function ScoreTrendChart({ data, startDate, endDate }) {
  const PAD = { t: 10, r: 8, b: 22, l: 26 };
  const W = 320, H = 120;
  const cW = W - PAD.l - PAD.r;
  const cH = H - PAD.t - PAD.b;

  const startMs = new Date(startDate).getTime();
  const endMs = new Date(endDate).getTime();
  const spanMs = endMs - startMs;

  const sc = data.map((d) => d.score);
  const lo = Math.floor(Math.min(...sc) / 5) * 5 - 5;
  const hi = Math.ceil(Math.max(...sc) / 5) * 5 + 5;

  const xS = (dateStr) => PAD.l + ((new Date(dateStr).getTime() - startMs) / spanMs) * cW;
  const yS = (v) => PAD.t + cH - ((v - lo) / (hi - lo)) * cH;

  const avgScore = Math.round(data.reduce((a, d) => a + d.score, 0) / data.length);
  const avgY = yS(avgScore);
  const pts = data.map((d) => `${xS(d.date)},${yS(d.score)}`).join(' ');

  const yTicks = [];
  for (let v = Math.ceil(lo / 10) * 10; v <= hi; v += 10) yTicks.push(v);

  const totalMonths = Math.round(spanMs / (30.44 * 24 * 3600 * 1000));
  const step = totalMonths <= 6 ? 1 : totalMonths <= 12 ? 2 : 4;
  const xLabels = [];
  const cur = new Date(startDate);
  cur.setDate(1);
  while (cur.getTime() <= endMs) {
    const x = xS(cur.toISOString().slice(0, 10));
    if (x >= PAD.l && x <= W - PAD.r) {
      xLabels.push({
        x,
        label: `${cur.getFullYear()}.${String(cur.getMonth() + 1).padStart(2, '0')}`,
      });
    }
    cur.setMonth(cur.getMonth() + step);
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      {yTicks.map((v) => (
        <g key={v}>
          <line x1={PAD.l} y1={yS(v)} x2={W - PAD.r} y2={yS(v)} stroke="rgba(255,255,255,0.08)" strokeWidth={0.5} />
          <text x={PAD.l - 3} y={yS(v) + 3.5} fontSize={8} textAnchor="end" fill="rgba(255,255,255,0.35)">{v}</text>
        </g>
      ))}
      <line x1={PAD.l} y1={avgY} x2={W - PAD.r} y2={avgY}
        stroke="rgba(100,200,100,0.55)" strokeWidth={1.5} strokeDasharray="4,3" />
      {data.length >= 2 && (
        <polyline points={pts} fill="none" stroke="rgba(100,200,100,0.85)" strokeWidth={2}
          strokeLinecap="round" strokeLinejoin="round" />
      )}
      {data.map((d, i) => (
        <circle key={i} cx={xS(d.date)} cy={yS(d.score)} r={3.5}
          fill="#0d1f0d" stroke="rgba(100,200,100,0.85)" strokeWidth={1.5} />
      ))}
      {xLabels.map(({ x, label }) => (
        <text key={label} x={x} y={H - 4} fontSize={7} textAnchor="middle" fill="rgba(255,255,255,0.35)">{label}</text>
      ))}
    </svg>
  );
}

const PERIOD_MONTHS = { '6m': 6, '12m': 12, '24m': 24 };
const PERIOD_KEY = 'handi0_dashboard_period';

function loadPeriod() {
  try {
    const saved = localStorage.getItem(PERIOD_KEY);
    return PERIOD_MONTHS[saved] ? saved : '6m';
  } catch {
    return '6m';
  }
}

export default function Dashboard() {
  const { profile, profileLoading, rounds, roundsLoading, hasLoaded, upcomingRound, deleteUpcomingRound } = useData();
  const [period, setPeriod] = useState(loadPeriod);
  const [showUpcomingModal, setShowUpcomingModal] = useState(false);
  const [trendModal, setTrendModal] = useState(null);

  const changePeriod = (p) => {
    setPeriod(p);
    try { localStorage.setItem(PERIOD_KEY, p); } catch { /* storage unavailable */ }
  };

  if (!hasLoaded && (profileLoading || roundsLoading)) return <LoadingSpinner />;

  const todayStr = new Date().toISOString().slice(0, 10);
  const activeUpcoming = upcomingRound?.date >= todayStr ? upcomingRound : null;

  const handicapIndex = computeHandicapIndex(rounds) ?? profile?.handicapIndex;
  const expMonths = golfExperienceMonths(profile?.golfStartDate);

  // Every stat below (except Handicap Index and Exp.) uses the selected period
  const periodMonths = PERIOD_MONTHS[period];
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - periodMonths);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  const periodRounds = rounds.filter((r) => r.date >= cutoffStr);

  const chartData = periodRounds
    .filter((r) => Number(r.totalScore))
    .map((r) => ({ date: r.date, score: Number(r.totalScore) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const scores = chartData.map((d) => d.score);
  const bestScore = scores.length ? Math.min(...scores) : null;
  const avgGross = scores.length ? Math.round(mean(scores)) : null;

  const driveData = periodRounds
    .filter((r) => r.longestDriveMeter)
    .map((r) => ({ date: r.date, score: Number(r.longestDriveMeter) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const lostData = periodRounds
    .filter((r) => r.lostBalls != null && r.lostBalls !== '')
    .map((r) => ({ date: r.date, score: Number(r.lostBalls) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const girData = periodRounds
    .filter((r) => r.avgGir)
    .map((r) => ({ date: r.date, score: Number(r.avgGir) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const puttsData = periodRounds
    .map((r) => {
      const hv = Object.values(r.holes || {}).filter((h) => h?.putts);
      const val = hv.length >= 9 ? hv.reduce((a, h) => a + Number(h.putts || 0), 0) : null;
      return val != null ? { date: r.date, score: val } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date));

  const driveVals = driveData.map((d) => d.score);
  const lostVals  = lostData.map((d) => d.score);
  const girVals   = girData.map((d) => d.score);
  const puttsVals = puttsData.map((d) => d.score);

  const mDrive = mean(driveVals);
  const mLost = mean(lostVals);
  const mGir = mean(girVals);
  const mPutts = mean(puttsVals);

  return (
    <div className="flex flex-col gap-4">
      {/* Upcoming Round slot */}
      {activeUpcoming && (
        <UpcomingRoundSlot upcomingRound={activeUpcoming} onClick={() => setShowUpcomingModal(true)} />
      )}

      {/* Upcoming Round modal */}
      {showUpcomingModal && activeUpcoming && (
        <UpcomingRoundModal
          upcomingRound={activeUpcoming}
          onDelete={async () => { await deleteUpcomingRound(); setShowUpcomingModal(false); }}
          onClose={() => setShowUpcomingModal(false)}
        />
      )}

      {/* Period selector — applies to all stats and charts below */}
      <div className="flex gap-1">
        {Object.keys(PERIOD_MONTHS).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => changePeriod(p)}
            className={`flex-1 text-xs min-h-[44px] rounded-lg font-semibold transition-colors ${
              period === p ? 'btn-glass' : ''
            }`}
            style={period !== p ? { color: 'var(--text-secondary)', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.09)' } : {}}
          >
            {PERIOD_MONTHS[p]} Months
          </button>
        ))}
      </div>

      {/* Handicap + Avg. Gross cards */}
      <div className="flex gap-2">
        <div className="glass-card text-center py-5 flex-1 min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>
            Handicap Index
          </p>
          <p className="text-5xl font-black mt-2" style={{ color: 'var(--text-primary)' }}>
            {handicapIndex != null ? handicapIndex : '—'}
          </p>
          <p className="text-[10px] mt-1" style={{ color: 'var(--text-secondary)' }}>
            {handicapIndex != null ? 'WHS · Last 20 rounds' : '8+ rounds to unlock'}
          </p>
        </div>
        <div className="glass-card text-center py-5 flex-1 min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>
            Avg. Gross
          </p>
          <p className="text-5xl font-black mt-2" style={{ color: 'var(--text-primary)' }}>
            {avgGross != null ? avgGross : '—'}
          </p>
          <p className="text-[10px] mt-1" style={{ color: 'var(--text-secondary)' }}>
            {scores.length > 0 ? `Last ${periodMonths} months` : 'No rounds in period'}
          </p>
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-3 gap-2">
        <StatCard label={`Exp.\n(months)`} value={expMonths} />
        <StatCard label="Rounds" value={periodRounds.length} />
        <StatCard label="Best Score" value={bestScore} />
      </div>
      <div className="grid grid-cols-4 gap-2">
        <StatCard
          label="Avg. Driver (m)"
          value={mDrive != null ? Math.round(mDrive) : null}
          trendVal={trend(driveVals, true)}
          onClick={() => setTrendModal({ label: 'Avg. Driver (m)', data: driveData })}
        />
        <StatCard
          label="Avg. GIR %"
          value={mGir != null ? `${Math.round(mGir)}%` : null}
          trendVal={trend(girVals, true)}
          onClick={() => setTrendModal({ label: 'Avg. GIR %', data: girData })}
        />
        <StatCard
          label="Avg. Putts"
          value={mPutts != null ? Math.round(mPutts) : null}
          trendVal={trend(puttsVals, false)}
          onClick={() => setTrendModal({ label: 'Avg. Putts / Round', data: puttsData })}
        />
        <StatCard
          label="Avg. Lost"
          value={mLost != null ? mLost.toFixed(1) : null}
          trendVal={trend(lostVals, false)}
          onClick={() => setTrendModal({ label: 'Avg. Lost Balls', data: lostData })}
        />
      </div>

      {/* Score Trend chart */}
      <div>
        <p className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--text-secondary)' }}>
          Cumulative Trends
        </p>
        <Card className="py-3 px-2">
          <p className="text-[10px] font-bold uppercase tracking-widest text-center mb-2" style={{ color: 'var(--text-secondary)' }}>
            Score Trend
          </p>
          {chartData.length >= 1
            ? <ScoreTrendChart key={period} data={chartData} startDate={cutoffStr} endDate={todayStr} />
            : <p className="text-xs text-center py-4" style={{ color: 'var(--text-secondary)' }}>Not enough data for this period</p>
          }
        </Card>
      </div>

      {rounds.length === 0 && (
        <Card className="text-center py-8">
          <p className="text-4xl mb-2">🏌️</p>
          <p className="font-medium" style={{ color: 'var(--text-primary)' }}>No rounds yet</p>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>Log your first round to get started</p>
        </Card>
      )}

      {/* Stat trend modal */}
      {trendModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}
          onClick={() => setTrendModal(null)}
        >
          <div
            className="w-full max-w-[412px] rounded-t-3xl p-4 pb-10"
            style={{ background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-3">
              <p className="text-xs font-bold uppercase tracking-widest" style={{ color: 'var(--text-secondary)' }}>
                {trendModal.label}
              </p>
              <button
                onClick={() => setTrendModal(null)}
                className="text-lg leading-none px-1"
                style={{ color: 'var(--text-secondary)' }}
              >✕</button>
            </div>
            {trendModal.data.length >= 2 ? (
              <ScoreTrendChart data={trendModal.data} startDate={cutoffStr} endDate={todayStr} />
            ) : (
              <p className="text-center text-sm py-10" style={{ color: 'var(--text-secondary)' }}>
                Not enough data in last {periodMonths} months
              </p>
            )}
            <p className="text-[10px] text-center mt-2" style={{ color: 'var(--text-secondary)' }}>
              * Last {periodMonths} months
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
