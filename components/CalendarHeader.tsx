"use client";
import { useState, useRef, useEffect } from "react";
import dayjs from "dayjs";
import localeData from "dayjs/plugin/localeData";
import { useSidebarLogic } from "../hooks/useSidebarLogic";
import { MonthYearPicker } from "./MonthYearPicker";
import { BrandLogo } from "./BrandLogo";
import { SearchingSpinner } from "./SearchingSpinner";

dayjs.extend(localeData);

// 1. THEME LAB
function ThemeLab({ customColors, onColorChange, onApplyPreset, theme, setTheme, isMobile }: any) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setIsOpen(false);
    };
    if (isOpen) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  return (
    <div className={`flex flex-col gap-1.5 relative ${isMobile ? 'items-end' : ''}`} ref={containerRef}>
      <button onMouseDown={(e) => e.stopPropagation()} onClick={() => setTheme('default')} className={`w-3.5 h-3.5 bg-yellow-500 border-2 ${theme === 'default' ? 'border-white' : 'border-transparent opacity-40'} hover:opacity-100 transition-all`} />
      <button onMouseDown={(e) => e.stopPropagation()} onClick={() => setTheme('cyberpunk')} className={`w-3.5 h-3.5 bg-pink-500 border-2 ${theme === 'cyberpunk' ? 'border-white' : 'border-transparent opacity-40'} hover:opacity-100 transition-all`} />
      <button onMouseDown={(e) => e.stopPropagation()} onClick={() => setTheme('minimalist')} className={`w-3.5 h-3.5 bg-neutral-500 border-2 ${theme === 'minimalist' ? 'border-white' : 'border-transparent opacity-40'} hover:opacity-100 transition-all`} />
      <button onMouseDown={(e) => e.stopPropagation()} onClick={() => setTheme('custom')} style={{ backgroundColor: customColors.primary }} suppressHydrationWarning className={`w-3.5 h-3.5 border-2 ${theme === 'custom' ? 'border-white' : 'border-transparent opacity-40'} hover:opacity-100 transition-all`} />
      <button onMouseDown={(e) => e.stopPropagation()} onClick={() => setIsOpen(!isOpen)} className={`w-3.5 h-3.5 bg-neutral-800 border-2 flex items-center justify-center text-[8px] font-black ${isOpen ? 'border-white' : 'border-transparent opacity-40'} hover:opacity-100 transition-all text-white`}>?</button>

      {isOpen && (
        <div onMouseDown={(e) => e.stopPropagation()} className={`absolute ${isMobile ? 'right-0' : 'left-full'} top-0 ${isMobile ? 'mt-8' : 'ml-3'} flex flex-col gap-3 bg-neutral-900 border border-white/10 p-3 rounded-sm shadow-2xl z-50 min-w-[165px]`}>
          <span className="text-[7px] text-neutral-500 font-black uppercase tracking-[0.2em] mb-1">Theme Lab</span>
          <div className="space-y-2">
            {[{ label: 'BG', key: 'bg' }, { label: 'PRI', key: 'primary' }, { label: 'BRD', key: 'border' }, { label: 'TXT', key: 'text' }, { label: 'ACC', key: 'muted' }].map((slot) => (
              <div key={slot.key} className="flex items-center gap-2">
                <span className="w-6 text-[8px] text-neutral-500 font-bold uppercase">{slot.label}</span>
                <input type="text" maxLength={7} value={customColors[slot.key] || ""} onChange={(e) => onColorChange(slot.key, e.target.value)} className="flex-1 min-w-0 bg-black border border-white/10 text-[10px] px-1.5 py-0.5 font-mono text-white outline-none" />
                <div className="relative w-4 h-4 border border-white/20 overflow-hidden cursor-pointer">
                  <input type="color" value={customColors[slot.key]} onMouseDown={(e) => e.stopPropagation()} onChange={(e) => onColorChange(slot.key, e.target.value)} className="absolute -inset-4 w-[300%] h-[300%] opacity-0 cursor-pointer z-50 block" />
                  <div style={{ backgroundColor: customColors[slot.key] }} className="absolute inset-0 w-full h-full z-10 pointer-events-none" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// 2. MAIN HEADER
export function CalendarHeader({ currentDate, setCurrentDate, isSyncing = false, activeTowns = [], onMenuClick, setActiveTowns, onRefresh, nearby = null, onAddNearby, onDismissNearby, showLocate = false, onLocate, locating = false, locateMessage = '', ...props }: any) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  
  const { theme, setTheme, scaled } = useSidebarLogic({ ...props, activeTowns, setActiveTowns });

  const [customColors, setCustomColors] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("local-bull-custom-theme");
      return saved ? JSON.parse(saved) : { bg: "#000000", primary: "#eab308", border: "#262626", text: "#ffffff", muted: "#737373" };
    }
    return { bg: "#000000", primary: "#eab308", border: "#262626", text: "#ffffff", muted: "#737373" };
  });

  useEffect(() => {
    localStorage.setItem("local-bull-custom-theme", JSON.stringify(customColors));
  }, [customColors]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'custom') {
      root.style.setProperty('--bg-main', customColors.bg);
      root.style.setProperty('--primary', customColors.primary);
      root.style.setProperty('--border-color', customColors.border);
      root.style.setProperty('--text-main', customColors.text);
      root.style.setProperty('--text-muted', customColors.muted);
    } else {
      ['--bg-main', '--primary', '--border-color', '--text-main', '--text-muted'].forEach(p => root.style.removeProperty(p));
    }
  }, [customColors, theme]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) setIsPickerOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleColorChange = (key: string, hex: string) => {
    setCustomColors((prev: any) => ({ ...prev, [key]: hex }));
    if (theme !== 'custom') setTheme('custom');
  };

  const handleRefresh = () => {
    Object.keys(localStorage).filter(k => k.startsWith('tm_synced')).forEach(k => localStorage.removeItem(k));
    onRefresh?.();
  };

  return (
    <div className="grid grid-cols-3 items-center p-6 border-b border-white/10 bg-[var(--bg-main)] sticky top-0 z-50 min-h-[130px]">
      
      {/* LEFT COLUMN */}
      <div className="flex flex-col items-start justify-center h-full relative pl-2">
        <button 
          onClick={onMenuClick}
          className="md:hidden absolute font-black tracking-tighter leading-none text-[var(--primary)] whitespace-nowrap pt-1 outline-none text-left"
          style={{ fontSize: '22px', left: '-20px', top: '-8px' }}
        >
          B L<span className="lowercase">o</span>CAL
        </button>

        <div className="flex h-full items-center">
          <button 
            onClick={onMenuClick} 
            className="md:hidden flex items-center justify-center w-[46px] h-[46px] shrink-0 aspect-square rounded-full border border-[var(--primary)]/50 text-[var(--primary)] transition-all hover:scale-105 active:scale-95 hover:bg-[var(--primary)]/10 p-0"
          >
            <BrandLogo className="w-7 h-7 shrink-0" />
          </button>
        </div>
        
        <div className="hidden md:flex">
          <ThemeLab customColors={customColors} onColorChange={handleColorChange} onApplyPreset={setCustomColors} theme={theme} setTheme={setTheme} />
        </div>
      </div>

      {/* CENTER COLUMN */}
      <div className="flex items-center justify-center gap-6 relative z-20">
        <button onClick={() => setCurrentDate(currentDate.subtract(1, "month"))} className="text-2xl text-neutral-500 hover:text-[var(--primary)] transition-colors font-light">&lt;</button>
        
        <div className="relative flex flex-col items-center text-center" ref={pickerRef}>
          <button 
            onClick={() => setIsPickerOpen(!isPickerOpen)} 
            style={{ color: 'var(--primary)' }} 
            className="group text-3xl font-black uppercase tracking-tighter leading-none whitespace-nowrap hover:opacity-80 transition-opacity"
          >
            {currentDate.format("MMM YYYY")}
          </button>
          
          <div className="flex flex-wrap justify-center gap-1.5 mt-2.5">
            {activeTowns.map((town: string) => (
              <span 
                key={town} 
                onClick={() => setActiveTowns?.(activeTowns.filter((t: string) => t !== town))}
                style={{ 
                  ...(scaled ? scaled(11.5) : { fontSize: '11.5px' }), 
                  borderColor: 'var(--primary)', 
                  color: 'var(--primary)' 
                }} 
                className="px-2 py-0.5 border font-bold uppercase cursor-pointer hover:bg-[var(--primary)] hover:text-[var(--bg-main)] transition-all truncate max-w-[130px]"
              >
                {town.replace(/-/g, ' ')}
              </span>
            ))}

            {/* "Near you" for new visitors. The suggestion (an instant guess from the
                visitor's IP address) adds the LoCAL in one tap; the target button runs
                an exact location check instead (the browser asks permission first);
                the x dismisses the suggestion for good. Outlined like the EVENT INFO
                box (theme-coloured border and text, filled on hover): larger while no
                LoCAL is selected (empty calendar), dashed chips once there is one. */}
            {(nearby || showLocate) && (
              <span className="inline-flex items-stretch max-w-full">
                {nearby && (
                  <button
                    onClick={onAddNearby}
                    title={`Show events in ${nearby.name}`}
                    style={scaled ? scaled(activeTowns.length === 0 ? 13 : 11.5) : undefined}
                    className={`font-black uppercase tracking-tighter truncate transition-all active:scale-95 ${
                      activeTowns.length === 0
                        ? 'px-3 py-1.5 border border-[var(--primary)] text-[var(--primary)] bg-transparent hover:bg-[var(--primary)] hover:text-[var(--bg-main)] max-w-[240px]'
                        : 'px-2 py-0.5 border border-dashed border-[var(--primary)] text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg-main)] max-w-[190px]'
                    }`}
                  >
                    <span aria-hidden>📍 </span>
                    <span className="hidden md:inline">Near you: </span>
                    {nearby.name} +
                  </button>
                )}
                {showLocate && (
                  <button
                    onClick={onLocate}
                    disabled={locating}
                    aria-label="Use my exact location"
                    title="Use my exact location (your browser will ask first)"
                    style={scaled ? scaled(nearby ? 11.5 : 13) : undefined}
                    className={`flex items-center gap-1.5 font-black uppercase tracking-tighter whitespace-nowrap transition-all active:scale-95 disabled:opacity-60 ${
                      nearby
                        ? 'px-2 border border-l-0 border-dashed border-[var(--primary)] text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--bg-main)]'
                        : 'px-3 py-1.5 border border-[var(--primary)] text-[var(--primary)] bg-transparent hover:bg-[var(--primary)] hover:text-[var(--bg-main)]'
                    }`}
                  >
                    <svg aria-hidden viewBox="0 0 24 24" className={`w-3.5 h-3.5 shrink-0 ${locating ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                      <circle cx="12" cy="12" r="6" />
                      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
                    </svg>
                    {!nearby && <span>{locating ? 'Locating…' : 'Find a LoCAL near me'}</span>}
                  </button>
                )}
                {nearby && (
                  <button
                    onClick={onDismissNearby}
                    aria-label={`Don't suggest ${nearby.name}`}
                    title="Don't suggest this"
                    className="px-1.5 border border-l-0 border-dashed border-[var(--primary)] text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors leading-none"
                  >
                    ×
                  </button>
                )}
              </span>
            )}
            {locateMessage && (
              <span style={scaled ? scaled(10) : undefined} className="basis-full text-center text-[var(--text-muted)] font-bold uppercase tracking-widest">
                {locateMessage}
              </span>
            )}
          </div>

          {/* Absolutely positioned so toggling the spinner never pushes the
              month label + town tags up (was shifting layout on mobile). */}
          <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 whitespace-nowrap pointer-events-none">
            <SearchingSpinner active={isSyncing} />
          </div>

          {isPickerOpen && (
            <MonthYearPicker 
              currentDate={currentDate}
              onSelect={(newDate) => {
                setCurrentDate(newDate);
                setIsPickerOpen(false);
              }}
              onClose={() => setIsPickerOpen(false)}
            />
          )}
        </div>

        <button onClick={() => setCurrentDate(currentDate.add(1, "month"))} className="text-2xl text-neutral-500 hover:text-[var(--primary)] transition-colors font-light">&gt;</button>
      </div>

      {/* RIGHT COLUMN — secret refresh */}
      <div className="flex justify-end pr-2 h-full items-center">
        <div
          onClick={handleRefresh}
          className="text-[8px] text-neutral-800 font-black uppercase tracking-widest vertical-rl rotate-180 hidden md:block cursor-pointer hover:text-neutral-600 transition-colors select-none"
        >
          LoCAL Bull
        </div>
        <div className="flex md:hidden">
          <ThemeLab customColors={customColors} onColorChange={handleColorChange} onApplyPreset={setCustomColors} theme={theme} setTheme={setTheme} isMobile />
        </div>
      </div>
    </div>
  );
}
