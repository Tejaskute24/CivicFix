// frontend/src/features/home/pages/LandingPage.tsx
import React, { useState, useEffect } from 'react';
import { InteractiveMap } from '../../map/components/InteractiveMap';
import { mapService } from '../../map/services/mapService';
import { adminService } from '../../admin/services/adminService';
import { ratnaService, LeaderboardUser } from '../../ratna/services/ratnaService';
import type { GeoJsonFeatureCollection, ComplaintCluster, ComplaintCategory } from '../../../core/types';
import {
  MapPin,
  CheckCircle2,
  AlertTriangle,
  PlusCircle,
  TrendingUp,
  Award,
  Zap,
  ArrowRight,
  ShieldCheck,
  Radio,
  Clock,
  Camera,
  Bot,
  Users,
  Trophy,
  Sparkles,
  Megaphone,
  Trash2,
  Leaf,
} from 'lucide-react';

interface LandingPageProps {
  onOpenReportModal: () => void;
  onNavigateToAuth: () => void;
  onNavigate?: (tab: string) => void;
}

const CATEGORIES: { label: string; value: ComplaintCategory; icon: string; count: number; desc: string }[] = [
  { label: 'Pothole & Roads', value: 'POTHOLE', icon: '🕳️', count: 1240, desc: 'Crater damage, fissures & road surface degradation' },
  { label: 'Streetlight Outages', value: 'STREETLIGHT', icon: '💡', count: 830, desc: 'Dark corridors & faulty electrical fixtures' },
  { label: 'Garbage Overflow', value: 'GARBAGE', icon: '🗑️', count: 950, desc: 'Waste accumulation & uncollected neighborhood bins' },
  { label: 'Water Leakage', value: 'WATER_LEAKAGE', icon: '💧', count: 620, desc: 'Pipeline bursts & drinking water supply leakages' },
  { label: 'Road Damage', value: 'ROAD_DAMAGE', icon: '🛣️', count: 410, desc: 'Broken sidewalks, divider damage & paving issues' },
  { label: 'Other Civic Hazards', value: 'OTHER', icon: '⚠️', count: 290, desc: 'Fallen trees, drainage blockages & public hazards' },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenReportModal,
  onNavigateToAuth,
  onNavigate,
}) => {
  const [geoJsonData, setGeoJsonData] = useState<GeoJsonFeatureCollection | null>(null);
  const [clusters, setClusters] = useState<ComplaintCluster[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [analytics, setAnalytics] = useState<any>(null);
  const [topChampions, setTopChampions] = useState<LeaderboardUser[]>([]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [geoRes, clusterRes, statsRes, boardRes] = await Promise.all([
          mapService.getGeoJsonFeed().catch(() => null),
          mapService.getClusters().catch(() => null),
          mapService.getMapSummary().catch(() => null),
          ratnaService.getLeaderboard({ limit: 3 }).catch(() => null),
        ]);
        if (geoRes?.data) setGeoJsonData(geoRes.data);
        if (clusterRes?.data) setClusters(clusterRes.data);
        if (statsRes?.data) setAnalytics(statsRes.data);
        if (boardRes?.data) setTopChampions(boardRes.data);
      } catch (err) {
        console.error('Failed to load landing data:', err);
      }
    };
    fetchData();
  }, []);

  const features = geoJsonData?.features || [];
  const filteredFeatures = features.filter((f) =>
    selectedCategory === 'ALL' ? true : f.properties.category === selectedCategory
  );

  const displayGeoJson: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    features: filteredFeatures,
  };

  const recentFeedItems = features.slice(0, 3);
  const totalReports = analytics?.overview?.totalComplaints ?? (features.length > 0 ? features.length : 142);
  const resolutionRate = analytics?.overview?.resolutionRate ?? 86;
  const avgHours = analytics?.overview?.avgResolutionHours ?? 18.4;

  return (
    <div className="animate-fadeIn">
      {/* 1. Hero Section */}
      <section
        className="relative w-full min-h-[640px] lg:min-h-[720px] overflow-hidden flex items-center pt-[110px] pb-12"
        style={{ background: 'linear-gradient(180deg,#8fc3f5 0%,#cfe6fb 45%,#f4f9ff 100%)' }}
      >
        <img
          src="/hero/mumbai-hero.webp"
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          width={2400}
          height={1000}
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="absolute inset-0 w-full h-full object-cover object-[right_center] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0.55) 35%, rgba(255,255,255,0) 65%)',
          }}
        />

        <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 md:px-8 flex flex-col lg:flex-row lg:items-center gap-8">
          {/* Left Hero Text */}
          <div className="w-full lg:w-[58%] flex flex-col items-start gap-5">
            <div>
              <h1 className="font-hero-serif text-4xl sm:text-5xl lg:text-[56px] font-bold text-[#0d2d52] tracking-tight leading-[1.1]">
                <span className="block lg:whitespace-nowrap">Your City. Our Responsibility.</span>
                <span className="block lg:whitespace-nowrap">Report &amp; Fix in Real Time.</span>
              </h1>
              <svg
                aria-hidden="true"
                viewBox="0 0 340 14"
                className="w-[260px] sm:w-[340px] h-3.5 mt-2"
                fill="none"
              >
                <defs>
                  <linearGradient id="heroBrushGrad" x1="0" y1="0" x2="340" y2="0" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M2 10C80 3 205 2 338 8"
                  stroke="url(#heroBrushGrad)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            <p className="text-lg text-slate-700 max-w-[520px] font-normal leading-relaxed">
              <strong className="font-semibold text-slate-900">Empowering Mumbaikars</strong> and Municipal authorities with
              smart solutions for a cleaner, greener and better Mumbai.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                onClick={onOpenReportModal}
                className="inline-flex items-center gap-2 bg-[#0d6e3f] hover:bg-[#095430] text-white font-semibold text-sm shadow-lg shadow-emerald-900/15 px-6 py-3.5 rounded-full transition"
              >
                <Megaphone className="w-4 h-4" />
                <span>Report an Issue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => document.getElementById('live-radar')?.scrollIntoView({ behavior: 'smooth' })}
                className="inline-flex items-center gap-2 bg-white hover:bg-slate-50 text-[#0d2d52] font-semibold text-sm border border-[#0d2d52]/25 shadow-sm px-6 py-3.5 rounded-full transition"
              >
                <MapPin className="w-4 h-4 text-[#0d2d52]" />
                <span>Explore Mumbai</span>
              </button>
            </div>

            <div className="w-full max-w-xl bg-white/80 backdrop-blur-sm rounded-2xl sm:rounded-full px-4 py-2.5 grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2 sm:gap-0 text-xs font-semibold text-[#0d2d52] shadow-sm">
              <div className="flex items-center gap-1.5 sm:pr-3 sm:border-r sm:border-slate-300/60">
                <Trash2 className="w-3.5 h-3.5 text-[#0d2d52]" />
                <span>Clean Mumbai</span>
              </div>
              <div className="flex items-center gap-1.5 sm:px-3 sm:border-r sm:border-slate-300/60">
                <Leaf className="w-3.5 h-3.5 text-[#0d6e3f]" />
                <span>Green Mumbai</span>
              </div>
              <div className="flex items-center gap-1.5 sm:px-3 sm:border-r sm:border-slate-300/60">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0d2d52]" />
                <span>Safe Mumbai</span>
              </div>
              <div className="flex items-center gap-1.5 sm:pl-3">
                <Users className="w-3.5 h-3.5 text-[#0d2d52]" />
                <span>Better Tomorrow</span>
              </div>
            </div>
          </div>

          {/* Right Hero Card: Latest Updates */}
          <div className="w-full lg:w-[400px] lg:absolute lg:right-[8%] lg:top-[24%]">
            <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-xl p-5 w-full">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center">
                    <Radio className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-slate-900 text-sm">Latest Updates</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate
                      ? onNavigate('map')
                      : document.getElementById('live-radar')?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="text-xs font-semibold text-[#0d2d52] hover:underline inline-flex items-center gap-1"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {recentFeedItems.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {recentFeedItems.map((item, idx) => {
                    const st = item.properties.status;
                    const isResolved = st === 'RESOLVED';
                    const isProgress = st === 'IN_PROGRESS' || st === 'ASSIGNED';
                    const dotColor = isResolved
                      ? 'bg-emerald-500'
                      : isProgress
                      ? 'bg-blue-500'
                      : 'bg-amber-500';
                    const pillClass = isResolved
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : isProgress
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200';
                    const pillLabel = isResolved
                      ? 'Resolved'
                      : isProgress
                      ? 'In Progress'
                      : 'Reported';

                    return (
                      <div key={item.properties.id || idx} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${dotColor}`} />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {item.properties.category.replace(/_/g, ' ')}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {item.properties.address || 'Mumbai'}
                            </p>
                          </div>
                        </div>
                        <span className={`shrink-0 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${pillClass}`}>
                          {pillLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div>
                  <div className="divide-y divide-slate-100">
                    {[
                      { title: 'Garbage Collection Schedule', ward: 'Ward F/N • 2h ago', status: 'On Track', dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                      { title: 'Water Supply Update', ward: 'Central Mumbai • 3h ago', status: 'In Progress', dot: 'bg-blue-500', pill: 'bg-blue-50 text-blue-700 border-blue-200' },
                      { title: 'Road Repair Work', ward: 'Dadar • 4h ago', status: 'Scheduled', dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-700 border-amber-200' },
                    ].map((row) => (
                      <div key={row.title} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${row.dot}`} />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">{row.title}</p>
                            <p className="text-[11px] text-slate-500 truncate">{row.ward}</p>
                          </div>
                        </div>
                        <span className={`shrink-0 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${row.pill}`}>
                          {row.status}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-2 text-right">Sample data</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-12 py-12">

      {/* 2. Live Municipal Stats Bar */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="stitch-card p-6 flex flex-col gap-2 relative overflow-hidden bg-white">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Registered Complaints</span>
          <div className="text-3xl font-black text-slate-900">{totalReports.toLocaleString()}</div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-green-700 mt-1">
            <TrendingUp className="w-4 h-4" />
            <span>Audited &amp; geo-clustered</span>
          </div>
        </div>

        <div className="stitch-card p-6 flex flex-col gap-2 relative overflow-hidden bg-white">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Resolution Rate</span>
          <div className="text-3xl font-black text-slate-900">{resolutionRate}%</div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-green-700 mt-1">
            <Award className="w-4 h-4" />
            <span>Target: &gt;80% municipal SLA</span>
          </div>
        </div>

        <div className="stitch-card p-6 flex flex-col gap-2 relative overflow-hidden bg-white">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Average Fix Time</span>
          <div className="text-3xl font-black text-slate-900">{avgHours} hrs</div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-600 mt-1">
            <Clock className="w-4 h-4" />
            <span>Standard target: &lt;24 hours</span>
          </div>
        </div>
      </section>

      {/* 3. How It Works (4 Steps) */}
      <section id="how-it-works" className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 shadow-sm space-y-6 scroll-mt-24">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <span className="text-xs font-black text-green-700 uppercase tracking-wider">Transparent Municipal Workflow</span>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900">How CivicFix Operates</h2>
          <p className="text-xs sm:text-sm text-slate-500">
            From your camera lens to verified repair in 4 accountable stages
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-4">
          <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-green-100 text-green-700 flex items-center justify-center mx-auto">
              <Camera className="w-6 h-6" />
            </div>
            <div className="text-xs font-black uppercase tracking-wider text-green-700">Step 1</div>
            <h3 className="font-bold text-sm text-slate-900">Photo &amp; GPS Tag</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Capture the hazard on camera with automated high-accuracy GPS coordinates.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center mx-auto">
              <Bot className="w-6 h-6" />
            </div>
            <div className="text-xs font-black uppercase tracking-wider text-blue-700">Step 2</div>
            <h3 className="font-bold text-sm text-slate-900">AI Clustering</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Gemini Vision AI filters duplicates and boosts priority near hospitals or schools.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <Users className="w-6 h-6" />
            </div>
            <div className="text-xs font-black uppercase tracking-wider text-amber-700">Step 3</div>
            <h3 className="font-bold text-sm text-slate-900">Authority Dispatches</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Assigned municipal officers triage, dispatch field crews, and submit repair photos.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="text-xs font-black uppercase tracking-wider text-purple-700">Step 4</div>
            <h3 className="font-bold text-sm text-slate-900">Confirm &amp; Earn Ratna</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Citizens confirm resolution with one click and earn Ratna points for local rewards.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Ratna Leaderboard Teaser */}
      {topChampions.length > 0 && (
        <section className="bg-gradient-to-r from-amber-50 to-orange-50 rounded-3xl border border-amber-200 p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <span className="text-xs font-black text-amber-800 uppercase tracking-wider">Top Citizen Stewards</span>
              <h2 className="text-2xl font-black text-slate-900 flex items-center gap-2">
                <Trophy className="w-6 h-6 text-amber-600" />
                Monthly Civic Champions
              </h2>
            </div>
            <span className="text-xs font-bold text-amber-900 bg-amber-200/70 px-3 py-1.5 rounded-xl">
              ✦ Ratna Honors Board
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {topChampions.map((champ, i) => (
              <div
                key={champ.id}
                className="bg-white rounded-2xl p-5 border border-amber-200/80 shadow-sm flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
                  <div>
                    <div className="font-black text-sm text-slate-900">{champ.name}</div>
                    <div className="text-[11px] text-slate-500">{champ.jurisdiction || 'City Steward'}</div>
                  </div>
                </div>
                <span className="text-xs font-black text-amber-800 bg-amber-100 px-2.5 py-1 rounded-xl">
                  ✦ {champ.ratnaTotal}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Category Directory Cards */}
      <section className="space-y-4">
        <div>
          <span className="text-xs font-bold text-green-700 uppercase tracking-wider">Category Directory</span>
          <h2 className="text-2xl font-bold text-slate-900">Browse Civic Issue Categories</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {CATEGORIES.map((cat) => (
            <div
              key={cat.value}
              onClick={() => setSelectedCategory(cat.value)}
              className={`stitch-card p-5 cursor-pointer flex flex-col justify-between transition-all ${
                selectedCategory === cat.value ? 'border-2 border-green-500 bg-green-50/50' : 'bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-3 mb-3">
                <span className="text-3xl">{cat.icon}</span>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                  {cat.count} Reports
                </span>
              </div>

              <div>
                <h3 className="font-bold text-slate-900 text-base mb-1">{cat.label}</h3>
                <p className="text-xs text-slate-500 leading-relaxed mb-4">{cat.desc}</p>
              </div>

              <div className="flex items-center gap-1 text-xs font-bold text-green-700">
                <span>View Cluster Map</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Live Map Section */}
      <section id="live-radar" className="space-y-4 scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="w-6 h-6 text-green-600" />
              Interactive Ward Map &amp; GeoJSON Feed
            </h2>
            <p className="text-xs text-slate-500">Real-time issue clustering with PostGIS 500m sensitive hospital &amp; school zones</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200">
            {['ALL', 'POTHOLE', 'STREETLIGHT', 'GARBAGE', 'WATER_LEAKAGE', 'ROAD_DAMAGE'].map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  selectedCategory === cat
                    ? 'bg-green-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                }`}
              >
                {cat.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[520px] w-full">
          <InteractiveMap geoJsonData={displayGeoJson} clusters={clusters} />
        </div>
      </section>
      </div>
    </div>
  );
};
