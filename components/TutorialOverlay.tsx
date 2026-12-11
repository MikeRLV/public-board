"use client";

export function TutorialOverlay({ nearby = null, onAddNearby, onLocate, locating = false, locateMessage = '' }: { nearby?: { name: string; kind: string } | null; onAddNearby?: () => void; onLocate?: () => void; locating?: boolean; locateMessage?: string }) {
  return (
    <div className="flex-1 relative bg-neutral-900/20 font-mono">

      {/* LoCAL callout — aligns with LoCALs label in sidebar */}
      <div className="absolute hidden md:flex items-start" style={{ top: '-14px', left: '2rem', zIndex: 50 }}>
        <div style={{ borderRightColor: 'var(--primary)', marginTop: '0.9rem' }}
          className="w-0 h-0 border-t-[12px] border-t-transparent border-b-[12px] border-b-transparent border-r-[20px] shrink-0 opacity-70" />
        <div style={{ borderColor: 'var(--primary)', backgroundColor: 'var(--bg-main)' }}
          className="border rounded-sm px-8 py-6 max-w-xl opacity-70 hover:opacity-100 transition-opacity">
          <p style={{ color: 'var(--primary)', fontSize: 'calc(16px * var(--text-scale, 1))' }}
            className="font-black uppercase tracking-tighter leading-relaxed">
            Pick a LoCAL to populate a calendar. If you know of one you can enter it directly, or click on{' '}
            <span className="underline">LoCALs</span> to see what's available. A LoCAL won't populate on the LoCAL list until an event is posted to it first.
          </p>
        </div>
      </div>

      {/* Tags callout — aligns with FILTERS label in sidebar */}
      <div className="absolute hidden md:flex items-start" style={{ top: '228px', left: '2rem', zIndex: 50 }}>
        <div style={{ borderRightColor: 'var(--primary)', marginTop: '0.9rem' }}
          className="w-0 h-0 border-t-[12px] border-t-transparent border-b-[12px] border-b-transparent border-r-[20px] shrink-0 opacity-70" />
        <div style={{ borderColor: 'var(--primary)', backgroundColor: 'var(--bg-main)' }}
          className="border rounded-sm px-8 py-6 max-w-xl opacity-70 hover:opacity-100 transition-opacity">
          <p style={{ color: 'var(--primary)', fontSize: 'calc(16px * var(--text-scale, 1))' }}
            className="font-black uppercase tracking-tighter leading-relaxed">
            Sort available events in each LoCAL using tags. If you don't know what you're looking for, click{' '}
            <span className="underline">Show All</span> to see everything that's going on.
          </p>
        </div>
      </div>

      {/* Mobile — stacked cards with arrow pointing to beehive */}
      <div className="flex md:hidden flex-col gap-6 p-6 pt-8">

        {/* "Near you" for new visitors (phones; desktop shows it in the header).
            With a suggestion: one tap shows that LoCAL, and a second button runs an
            exact location check instead. Without one: the location check alone.
            Buttons are outlined like the EVENT INFO box and fill on hover. */}
        <div style={{ borderColor: 'var(--primary)', backgroundColor: 'var(--bg-main)' }}
          className="border rounded-sm px-6 py-5 flex flex-col items-center gap-3 text-center">
          <p style={{ color: 'var(--primary)', fontSize: 'calc(14px * var(--text-scale, 1))' }}
            className="font-black uppercase tracking-tighter leading-tight">
            {nearby ? <>📍 Looks like you&apos;re near {nearby.name}</> : <>📍 Find events near you</>}
          </p>
          {nearby && (
            <button onClick={onAddNearby}
              style={{ fontSize: 'calc(13px * var(--text-scale, 1))' }}
              className="w-full px-4 py-3 border border-[var(--primary)] text-[var(--primary)] bg-transparent hover:bg-[var(--primary)] hover:text-[var(--bg-main)] font-black uppercase tracking-tighter active:scale-95 transition-all">
              Show {nearby.name} events
            </button>
          )}
          <button onClick={onLocate} disabled={locating}
            style={{ fontSize: `calc(${nearby ? 11 : 13}px * var(--text-scale, 1))` }}
            className={`w-full border border-[var(--primary)] text-[var(--primary)] bg-transparent hover:bg-[var(--primary)] hover:text-[var(--bg-main)] font-black uppercase tracking-tighter active:scale-95 transition-all disabled:opacity-60 ${nearby ? 'px-4 py-2 border-dashed' : 'px-4 py-3'}`}>
            {locating ? 'Locating…' : nearby ? 'Not right? Use my exact location' : 'Use my location'}
          </button>
          {locateMessage ? (
            <p style={{ fontSize: 'calc(10px * var(--text-scale, 1))' }} className="text-[var(--text-muted)] uppercase tracking-widest font-bold">
              {locateMessage}
            </p>
          ) : nearby?.kind === 'own-city' ? (
            <p style={{ fontSize: 'calc(10px * var(--text-scale, 1))' }} className="text-[var(--text-muted)] uppercase tracking-widest font-bold">
              New LoCAL: events load on first visit
            </p>
          ) : null}
        </div>

        {/* LoCAL card with arrow pointing up-left to beehive */}
        <div className="relative">
          {/* Arrow pointing up-left (hidden: the near-you card now sits above this one) */}
          <div className="absolute -top-6 left-4 hidden flex-col items-center">
            <div style={{ borderBottomColor: 'var(--primary)' }}
              className="w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-b-[14px] opacity-70" />
            <div style={{ backgroundColor: 'var(--primary)' }} className="w-0.5 h-4 opacity-70" />
          </div>
          <div style={{ borderColor: 'var(--primary)', backgroundColor: 'var(--bg-main)' }}
            className="border rounded-sm px-6 py-5 opacity-80">
            <p style={{ color: 'var(--primary)', fontSize: 'calc(14px * var(--text-scale, 1))' }}
              className="font-black uppercase tracking-tighter leading-relaxed">
              Click on the Bee-Hive above to open the sidebar. You can sort LoCAL calendars by either clicking or filling in an area. A LoCAL can be entered, but will not populate events until something is posted.
            </p>
          </div>
        </div>

        {/* Tags card */}
        <div style={{ borderColor: 'var(--primary)', backgroundColor: 'var(--bg-main)' }}
          className="border rounded-sm px-6 py-5 opacity-80">
          <p style={{ color: 'var(--primary)', fontSize: 'calc(14px * var(--text-scale, 1))' }}
            className="font-black uppercase tracking-tighter leading-relaxed">
            Sort events by using the tags and toggles in the sidebar. If you don't know what you're looking for, check{' '}
            <span className="underline">Show All</span>. Feel free to add any tags to events you see fit.
          </p>
        </div>

      </div>

    </div>
  );
}