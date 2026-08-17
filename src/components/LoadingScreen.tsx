import React from 'react';
import varadayapalliLogo from '@/assets/varadayapalli-logo.png';
import villageConnectLogo from '@/assets/village-connect-logo.png';
import { useVillage } from '@/contexts/VillageContext';
import { useTranslation } from '@/contexts/LanguageContext';
import { Sparkles, ShieldCheck } from 'lucide-react';

interface LoadingScreenProps {
  message?: string;
  messageTe?: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ message, messageTe }) => {
  let villageName = 'వరదయపల్లి';
  let villageNameEn = 'Varadayapalli';
  let villageLogo = varadayapalliLogo;

  try {
    const villageContext = useVillage();
    if (villageContext?.currentVillage) {
      const v = villageContext.currentVillage;
      if ('name_te' in v && (v as any).name_te) {
        villageName = (v as any).name_te;
      } else if (v.name) {
        villageName = v.name === 'Varadayapalli' ? 'వరదయపల్లి' : v.name;
      }
      if (v.name) villageNameEn = v.name;
      if (v.logo_url) villageLogo = v.logo_url;
    }
  } catch {
    // Village context not yet initialized, fallback to defaults
  }

  let language = 'en';
  try {
    const langContext = useTranslation();
    if (langContext?.language) {
      language = langContext.language;
    }
  } catch {
    // Language context fallback
  }

  const defaultMsgTe = messageTe || 'గ్రామ సమాచారాన్ని సిద్ధం చేస్తోంది...';
  const defaultMsgEn = message || 'Loading Village Connect...';

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-between min-h-screen bg-gradient-to-b from-emerald-950 via-emerald-900 to-slate-950 text-white overflow-hidden select-none px-6 py-10">
      {/* Decorative ambient background glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-emerald-500/20 rounded-full blur-3xl pointer-events-none animate-pulse" />
      <div className="absolute bottom-10 right-10 w-72 h-72 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Top Badge */}
      <div className="relative z-10 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs text-emerald-200 font-medium tracking-wide shadow-sm animate-fade-in">
        <Sparkles size={14} className="text-amber-400 animate-spin-slow" />
        <span>డిజిటల్ గ్రామ వేదిక • Digital Village Platform</span>
      </div>

      {/* Main Content Area */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm my-auto space-y-6">
        {/* Glowing Village Icon Container */}
        <div className="relative group">
          {/* Outer Rotating Glow Ring */}
          <div className="absolute -inset-3 rounded-3xl bg-gradient-to-r from-emerald-500 via-amber-400 to-green-400 opacity-65 blur-md animate-pulse" />
          
          {/* Inner Card */}
          <div className="relative w-28 h-28 rounded-2xl bg-slate-900/90 border border-emerald-400/30 p-2.5 shadow-2xl flex items-center justify-center backdrop-blur-xl transition-transform duration-500 group-hover:scale-105">
            <img 
              src={villageLogo} 
              alt={villageNameEn} 
              className="w-full h-full object-contain drop-shadow-md rounded-xl" 
              onError={(e) => {
                // Fallback to local asset if remote fails
                (e.target as HTMLImageElement).src = varadayapalliLogo;
              }}
            />
          </div>

          {/* Micro Verification Icon */}
          <div className="absolute -bottom-2 -right-2 bg-emerald-500 text-slate-950 p-1.5 rounded-full shadow-lg border-2 border-slate-900">
            <ShieldCheck size={14} strokeWidth={2.5} />
          </div>
        </div>

        {/* Welcome Text Header */}
        <div className="space-y-1.5 animate-slide-up">
          <p className="text-xs font-semibold text-amber-300 uppercase tracking-widest">
            స్వాగతం • WELCOME TO
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-snug">
            {villageName} <span className="text-emerald-300 font-normal">కనెక్ట్</span>
          </h1>
          <p className="text-sm font-medium text-emerald-200/80">
            {villageNameEn} Digital Connect Hub
          </p>
        </div>

        {/* Tagline */}
        <div className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 font-medium leading-relaxed">
          మన గ్రామం • మన సముదాయం • మన డిజిటల్ వేదిక
        </div>

        {/* Animated Progress Bar & Status */}
        <div className="w-full space-y-3 pt-2">
          {/* Custom Animated Shimmer Progress Track */}
          <div className="relative w-full h-2 bg-slate-800/80 rounded-full overflow-hidden border border-emerald-500/20">
            <div className="absolute top-0 bottom-0 left-0 bg-gradient-to-r from-emerald-500 via-green-400 to-amber-400 rounded-full animate-[loadingProgress_2s_infinite_ease-in-out] w-full" />
          </div>

          {/* Loading status subtitle */}
          <p className="text-xs text-emerald-200/90 font-medium animate-pulse">
            {language === 'te' ? defaultMsgTe : defaultMsgEn}
          </p>
        </div>
      </div>

      {/* Footer Branding */}
      <div className="relative z-10 text-center space-y-1 animate-fade-in">
        <p className="text-[11px] font-medium text-slate-400">
          Powered by <span className="text-emerald-400 font-semibold">Village Connect Hub</span>
        </p>
        <div className="flex justify-center items-center gap-3 text-[10px] text-slate-500">
          <span>📢 వార్తలు</span>
          <span>•</span>
          <span>💬 చర్చలు</span>
          <span>•</span>
          <span>🏆 ఆటలు</span>
          <span>•</span>
          <span>🏛️ అభివృద్ధి</span>
        </div>
      </div>
    </div>
  );
};

export default LoadingScreen;
