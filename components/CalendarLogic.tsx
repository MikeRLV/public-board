"use client";
import { useState, useMemo, useSyncExternalStore } from "react";
import dayjs from "dayjs";
import { createClient } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useCalendarData } from "../hooks/useCalendarData"; 
import { useBackToClose } from "../hooks/useBackToClose";
import { useNearbyLocal } from "../hooks/useNearbyLocal";
import { Sidebar } from "./Sidebar"; 
import { CalendarHeader } from "./CalendarHeader";
import { CalendarGrid } from "./CalendarGrid";
import { DayDetailsModal } from "./DayDetailsModal";
import { TutorialOverlay } from "./TutorialOverlay";
import { PostEventModal } from "./PostEventModal";
import { BrowseModal } from "./BrowseModal";
import { BANNED_WORDS_SET } from "../lib/bannedWords";
import { castVote } from "../lib/castVote";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

type CalendarProps = { city: string; initialLocals?: string[]; initialTags?: string[] };

const subscribeNever = () => () => {};

// "Today" and the starting month come from the VISITOR'S clock, so the calendar is only
// rendered in the browser. The server (or the build, for the static home page) has its
// own clock in UTC: after 4 PM Pacific it already says tomorrow, and the page it sent
// showed the wrong day until React noticed the mismatch and redrew it.
export function CalendarLogic(props: CalendarProps) {
  const inBrowser = useSyncExternalStore(subscribeNever, () => true, () => false);
  if (!inBrowser) return <div className="min-h-screen" aria-busy="true" />;
  return <CalendarLogicInner {...props} />;
}

function CalendarLogicInner({ city, initialLocals = [], initialTags = [] }: CalendarProps) {
  const router = useRouter();
  const [currentDate, setCurrentDate] = useState(dayjs());
  const [activeDay, setActiveDay] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  // BrowseModal unified state
  const [isBrowseOpen, setIsBrowseOpen] = useState(false);
  const [browseType, setBrowseType] = useState<'locals' | 'trending' | 'all-tags'>('locals');

  const openBrowse = (type: 'locals' | 'trending' | 'all-tags') => {
    setBrowseType(type);
    setIsBrowseOpen(true);
  };

  // Phone Back button closes the sidebar / open modal instead of leaving the site
  useBackToClose(isSidebarOpen, () => setIsSidebarOpen(false));
  useBackToClose(!!activeDay, () => setActiveDay(null));
  useBackToClose(isBrowseOpen, () => setIsBrowseOpen(false));

  const {
    userId, events, isSyncing, filteredEvents, weightedTags, weightedLocals, allTimeTags,
    savedLocations, activeTags, setActiveTags,
    activeTowns, setActiveTowns, filterMode, setFilterMode, showAllEvents, setShowAllEvents,
    excludeMode, setExcludeMode,
    showSpam, setShowSpam, showAllAges, setShowAllAges, show18, setShow18, show21, setShow21,
    showPromoted, setShowPromoted,
    searchQuery, setSearchQuery,
    slugify, fetchEvents
  } = useCalendarData(city, currentDate, initialLocals, initialTags);

  // Adding a LoCAL with no tags picked would leave the calendar empty, so switch
  // Show All on. If tags are already selected the visitor is filtering on purpose —
  // leave that alone (turning Show All on would flip those tags into EXCLUDE).
  const showAllForNewLocal = () => {
    if (activeTags.length === 0) setShowAllEvents(true);
  };

  // "Near you" LoCAL suggestion for new visitors (see hooks/useNearbyLocal.ts).
  const { nearby, dismissNearby, locateNearby, locating, locateMessage, showLocate } = useNearbyLocal(activeTowns);
  const addLocalSlug = (slug: string) => {
    if (activeTowns.includes(slug)) return;
    setActiveTowns([...activeTowns, slug]);
    showAllForNewLocal();
  };
  const addNearby = () => {
    if (nearby) addLocalSlug(nearby.slug);
  };
  // The visitor asked for an exact location check (the browser asks permission first):
  // add the LoCAL it finds straight away.
  const locateAndAdd = async () => {
    const found = await locateNearby();
    if (found) addLocalSlug(found.slug);
  };

  // Day pop-up navigation (Previous / Next buttons, swipe on phones). Events load a
  // month at a time, so crossing a month boundary moves the calendar along too.
  const changeActiveDay = (day: string) => {
    setActiveDay(day);
    if (!dayjs(day).isSame(currentDate, 'month')) setCurrentDate(dayjs(day));
  };

  const [formState, setFormState] = useState({
    title: "", town: "", place: "", price: "", desc: "", date: "", tags: "", image: null as File | null,
    isAllAges: false, is18Plus: false, is21Plus: false 
  });

  const todayStr = useMemo(() => dayjs().format('YYYY-MM-DD'), []);

  const handlePostSubmit = async () => {
    if (isUploading || !formState.image || !formState.town) return;

    const localsArray = formState.town
      .split(',')
      .map(t => slugify(t))
      .filter(t => t !== "" && !BANNED_WORDS_SET.has(t));

    if (localsArray.length === 0) return alert("Prohibited or empty LoCAL name.");

    // Posting goes through the server in two steps, both validated and rate limited
    // there (the browser has no permission to write events or upload on its own):
    //   1. /api/upload-url hands back a one-time slot for the flyer image;
    //   2. /api/post-flyer creates the event, or, when the same title already exists
    //      on that date, adds these LoCALs and tags to it instead.
    const postJson = async (url: string, payload: unknown) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? 'Something went wrong. Please try again.');
      return data;
    };

    setIsUploading(true);
    try {
      const ext = (formState.image.name.split('.').pop() || '').toLowerCase();
      const slot = await postJson('/api/upload-url', { local: localsArray[0], ext });

      const { error: uploadError } = await supabase.storage
        .from('flyers')
        .uploadToSignedUrl(slot.path, slot.token, formState.image);
      if (uploadError) throw uploadError;

      const tags = formState.tags.split(',').map(t => slugify(t)).filter(t => t !== "");
      const posted = await postJson('/api/post-flyer', {
        title: formState.title,
        locals: localsArray,
        place: formState.place,
        price: formState.price,
        description: formState.desc,
        date: formState.date,
        imagePath: slot.path,
        tags,
      });

      if (posted.wasDuplicate) alert("This event was already posted, so your LoCALs and tags were added to it.");
      setFormState({ title: "", town: "", place: "", price: "", desc: "", date: "", tags: "", image: null, isAllAges: false, is18Plus: false, is21Plus: false });
      setIsPostModalOpen(false);
      fetchEvents();
    } catch (err: any) {
      alert("Error: " + err.message);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="flex min-h-screen font-mono text-sm text-white bg-black">
      <Sidebar 
        currentCity={city} 
        activeTags={activeTags} 
        setActiveTags={setActiveTags} 
        activeTowns={activeTowns} 
        setActiveTowns={(towns: string[]) => setActiveTowns(towns.map((t: string) => slugify(t)))}
        onLocalAdded={showAllForNewLocal}
        savedLocations={savedLocations}
        filterMode={filterMode} 
        setFilterMode={setFilterMode} 
        trendingTags={weightedTags} 
        onTrendingClick={() => openBrowse('trending')}
        onBucketClick={() => openBrowse('locals')}
        onTagsClick={() => openBrowse('all-tags')}
        showAllEvents={showAllEvents}
        setShowAllEvents={setShowAllEvents}
        excludeMode={excludeMode}
        setExcludeMode={setExcludeMode}
        showSpam={showSpam} 
        setShowSpam={setShowSpam} 
        showAllAges={showAllAges} 
        setShowAllAges={setShowAllAges} 
        show18={show18} 
        setShow18={setShow18} 
        show21={show21}
        setShow21={setShow21}
        showPromoted={showPromoted}
        setShowPromoted={setShowPromoted}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onAddEvent={() => setIsPostModalOpen(true)}
        isOpen={isSidebarOpen} 
        onClose={() => setIsSidebarOpen(false)} 
        filteredEvents={filteredEvents} 
        hasEventsThisMonth={events && events.length > 0}
      />
      
      <div className="flex-1 flex flex-col h-screen overflow-visible">
        <CalendarHeader
          currentDate={currentDate}
          setCurrentDate={setCurrentDate}
          isSyncing={isSyncing}
          activeTowns={activeTowns}
          setActiveTowns={setActiveTowns} 
          onMenuClick={() => setIsSidebarOpen(true)} 
          onRefresh={() => {
            Object.keys(localStorage).filter(k => k.startsWith('tm_synced')).forEach(k => localStorage.removeItem(k));
            fetchEvents();
          }}
          activeTags={activeTags} 
          setActiveTags={setActiveTags}
          nearby={nearby}
          onAddNearby={addNearby}
          onDismissNearby={dismissNearby}
          showLocate={showLocate}
          onLocate={locateAndAdd}
          locating={locating}
          locateMessage={locateMessage}
        />
        
        {activeTowns.length === 0 && !city ? (
          <TutorialOverlay nearby={nearby} onAddNearby={addNearby} onLocate={locateAndAdd} locating={locating} locateMessage={locateMessage} />
        ) : (
          <CalendarGrid 
            currentDate={currentDate} 
            todayStr={todayStr} 
            activeDay={activeDay} 
            setActiveDay={setActiveDay} 
            filteredEvents={filteredEvents} 
            city={city || activeTowns[0]} 
          />
        )}
        
        {activeDay && (
          <DayDetailsModal 
            activeDay={activeDay} 
            events={filteredEvents}
            isLoading={isSyncing}
            onChangeDay={changeActiveDay}
            onClose={() => setActiveDay(null)}
            onVote={async (flyerId: string, tagName: string, voteVal: number) => {
              if (!flyerId || !tagName) { fetchEvents(); return; }

              // Votes go through /api/vote: the server identifies the voter by network
              // and rate-limits, so the browser cannot invent voters.

              // Spam is always single flyer, no lock
              if (tagName === 'spam') {
                await castVote(flyerId, 'spam', 1);
                fetchEvents();
                return;
              }

              const thisEvent = filteredEvents.find((e: any) => e.id === flyerId);
              if (!thisEvent) return;

              const lockKey = `voted:${thisEvent.title.toLowerCase()}:${tagName}`;
              const prevVote = localStorage.getItem(lockKey);

              // Block if already voted the same direction
              if (prevVote !== null && parseInt(prevVote) === voteVal) return;

              // Send raw voteVal — the vote function tracks per-voter and handles its own delta
              const recorded = await castVote(flyerId, tagName, voteVal === -1 ? -1 : 1);

              if (recorded) localStorage.setItem(lockKey, voteVal.toString());
              fetchEvents();
            }}
            weightedTags={weightedTags} 
            onPostClick={() => setIsPostModalOpen(true)} 
          />
        )}
        
        <PostEventModal 
          isOpen={isPostModalOpen} 
          onClose={() => setIsPostModalOpen(false)} 
          formState={formState} 
          setFormState={setFormState} 
          onSave={handlePostSubmit} 
          isUploading={isUploading} 
          todayStr={todayStr} 
          weightedTags={weightedTags} 
          weightedLocals={weightedLocals} 
        />

        <BrowseModal
          isOpen={isBrowseOpen}
          onClose={() => setIsBrowseOpen(false)}
          type={browseType}
          weightedLocals={weightedLocals}
          activeTowns={activeTowns}
          onAddTown={(loc: string) => {
            setActiveTowns([...activeTowns, slugify(loc)]);
            showAllForNewLocal();
          }}
          onRemoveTown={(loc: string) => setActiveTowns(activeTowns.filter(t => t !== loc))}
          weightedTags={weightedTags}
          allTimeTags={allTimeTags ?? []}
          activeTags={activeTags}
          setActiveTags={setActiveTags}
        />
      </div>
    </div>
  );
}
