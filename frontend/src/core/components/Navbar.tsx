// frontend/src/core/components/Navbar.tsx
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { toast } from './Toast';
import {
  Home,
  ChevronDown,
  AlertCircle,
  User as UserIcon,
  LogOut,
  Menu,
  X,
  Award,
} from 'lucide-react';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenReportModal?: () => void;
}

type DropdownKey = 'services' | 'explore' | 'citizen' | null;

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onOpenReportModal,
}) => {
  const { user, logout, refreshUser } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<DropdownKey>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let lastRefresh = 0;
    const onFocus = () => {
      if (!user) return;
      const now = Date.now();
      if (now - lastRefresh >= 60_000) {
        lastRefresh = now;
        refreshUser();
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user, refreshUser]);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY >= 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdown(null);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const isTranslucent = activeTab === 'landing' && !isScrolled;

  const servicesItems = [
    { id: 'report', label: 'Report an Issue' },
    ...(user?.role === 'AUTHORITY' || user?.role === 'ADMIN'
      ? [{ id: 'authority', label: 'Triage Queue' }]
      : []),
    ...(user?.role === 'ADMIN' ? [{ id: 'admin', label: 'Admin Portal' }] : []),
  ];

  const exploreItems = [
    { id: 'map', label: 'Live Radar' },
    { id: 'analytics', label: 'City Analytics' },
  ];

  const citizenItems = [
    ...(user ? [{ id: 'citizen', label: 'My Complaints' }] : []),
    ...(user?.role === 'CITIZEN' ? [{ id: 'ratna', label: 'Ratna Rewards' }] : []),
    ...(user ? [{ id: 'settings', label: 'Settings' }] : []),
  ];

  const handleSelect = (id: string) => {
    setActiveTab(id);
    setOpenDropdown(null);
    setMobileMenuOpen(false);
  };

  const handleAboutClick = () => {
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    if (activeTab !== 'landing') {
      setActiveTab('landing');
      setTimeout(() => {
        document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } else {
      document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header
      ref={navRef}
      className={`w-full z-[9999] transition-all duration-200 ${
        isTranslucent
          ? 'fixed top-0 bg-white/75 backdrop-blur-md'
          : 'sticky top-0 bg-white border-b border-slate-200 shadow-sm'
      }`}
    >
      <div className="h-[72px] max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
        {/* Left: Building+Leaf SVG + CivicFix + vertical divider */}
        <div className="flex items-center gap-4 shrink-0">
          <div
            onClick={() => handleSelect('landing')}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 36 36"
              className="w-9 h-9 shrink-0"
              fill="none"
            >
              <rect x="4" y="10" width="12" height="20" rx="2" fill="#0d6e3f" />
              <rect x="7" y="14" width="2.5" height="2.5" fill="#ffffff" />
              <rect x="10.5" y="14" width="2.5" height="2.5" fill="#ffffff" />
              <rect x="7" y="19" width="2.5" height="2.5" fill="#ffffff" />
              <rect x="10.5" y="19" width="2.5" height="2.5" fill="#ffffff" />
              <path
                d="M18 28C26 28 31 22 31 12C23 12 18 17 18 28Z"
                fill="#16a34a"
              />
              <path
                d="M18 28C21 22 24 18 28 15"
                stroke="#ffffff"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <span className="font-extrabold text-xl tracking-tight text-[#0d2d52]">
              Civic<span className="text-[#0d6e3f]">Fix</span>
            </span>
          </div>
          <div className="hidden lg:block h-6 w-px bg-slate-300/80" />
        </div>

        {/* Center: Desktop Navigation */}
        <nav className="hidden lg:flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSelect('landing')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition ${
              activeTab === 'landing'
                ? 'bg-[#0d2d52] text-white shadow-sm'
                : 'text-slate-700 hover:text-[#0d2d52] hover:bg-slate-100/80'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            <span>Home</span>
          </button>

          {/* Services Dropdown */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openDropdown === 'services'}
              onClick={() => setOpenDropdown(openDropdown === 'services' ? null : 'services')}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 hover:text-[#0d2d52] hover:bg-slate-100/80 transition"
            >
              <span>Services</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openDropdown === 'services' && (
              <div className="absolute left-0 mt-2 w-48 bg-white rounded-xl shadow-lg border border-slate-100 py-1.5 z-50">
                {servicesItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full text-left px-4 py-2 text-xs font-semibold hover:bg-slate-50 ${
                      activeTab === item.id ? 'text-[#0d6e3f]' : 'text-slate-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Explore Dropdown */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openDropdown === 'explore'}
              onClick={() => setOpenDropdown(openDropdown === 'explore' ? null : 'explore')}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 hover:text-[#0d2d52] hover:bg-slate-100/80 transition"
            >
              <span>Explore</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {openDropdown === 'explore' && (
              <div className="absolute left-0 mt-2 w-44 bg-white rounded-xl shadow-lg border border-slate-100 py-1.5 z-50">
                {exploreItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full text-left px-4 py-2 text-xs font-semibold hover:bg-slate-50 ${
                      activeTab === item.id ? 'text-[#0d6e3f]' : 'text-slate-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Citizen Corner Dropdown (hidden if empty) */}
          {citizenItems.length > 0 && (
            <div className="relative">
              <button
                type="button"
                aria-expanded={openDropdown === 'citizen'}
                onClick={() => setOpenDropdown(openDropdown === 'citizen' ? null : 'citizen')}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 hover:text-[#0d2d52] hover:bg-slate-100/80 transition"
              >
                <span>Citizen Corner</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {openDropdown === 'citizen' && (
                <div className="absolute left-0 mt-2 w-48 bg-white rounded-xl shadow-lg border border-slate-100 py-1.5 z-50">
                  {citizenItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      className={`w-full text-left px-4 py-2 text-xs font-semibold hover:bg-slate-50 ${
                        activeTab === item.id ? 'text-[#0d6e3f]' : 'text-slate-700'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* About */}
          <button
            type="button"
            onClick={handleAboutClick}
            className="px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 hover:text-[#0d2d52] hover:bg-slate-100/80 transition"
          >
            About
          </button>
        </nav>

        {/* Right: Report Issue + Login / User */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => (onOpenReportModal ? onOpenReportModal() : handleSelect('report'))}
            className="hidden sm:inline-flex items-center gap-1.5 bg-[#0d6e3f] hover:bg-[#095430] text-white font-semibold text-xs px-4 py-2 rounded-full shadow-sm transition"
          >
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Report Issue</span>
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              {user.role === 'CITIZEN' && (
                <button
                  type="button"
                  onClick={() => handleSelect('ratna')}
                  className="hidden sm:inline-flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-full text-xs font-bold transition"
                >
                  <Award className="w-3.5 h-3.5 text-amber-600" />
                  <span>{user.ratnaTotal ?? 0}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSelect('settings')}
                className="w-8 h-8 rounded-full bg-[#0d2d52] text-white text-xs font-bold flex items-center justify-center"
                title={user.name}
              >
                {user.name?.charAt(0).toUpperCase() || 'U'}
              </button>
              <button
                type="button"
                onClick={() => {
                  logout();
                  toast.success('Logged out successfully.');
                  handleSelect('landing');
                }}
                className="p-2 rounded-full text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleSelect('auth')}
              className="inline-flex items-center gap-1.5 bg-[#0d2d52] hover:bg-[#091f3a] text-white font-semibold text-xs px-4 py-2 rounded-full shadow-sm transition"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>Login</span>
            </button>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-4 shadow-lg">
          <button
            type="button"
            onClick={() => handleSelect('landing')}
            className="w-full text-left px-3 py-2 rounded-lg text-sm font-bold text-[#0d2d52] bg-slate-50"
          >
            Home
          </button>

          <div>
            <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Services
            </p>
            {servicesItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {item.label}
              </button>
            ))}
          </div>

          <div>
            <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Explore
            </p>
            {exploreItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {item.label}
              </button>
            ))}
          </div>

          {citizenItems.length > 0 && (
            <div>
              <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Citizen Corner
              </p>
              {citizenItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={handleAboutClick}
            className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            About
          </button>

          <button
            type="button"
            onClick={() => (onOpenReportModal ? onOpenReportModal() : handleSelect('report'))}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#0d6e3f] text-white font-semibold text-sm px-4 py-2.5 rounded-full"
          >
            <AlertCircle className="w-4 h-4" />
            <span>Report Issue</span>
          </button>
        </div>
      )}
    </header>
  );
};
