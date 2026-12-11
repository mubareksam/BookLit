'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import {
  Activity,
  ChevronRight,
  Compass,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UserCheck,
  Users,
} from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { haptic } from '@/lib/haptics';
import { DiscoveredReader, fetchDiscovery } from '@/lib/discoveryClient';
import { GENRE_META } from '@/lib/types';
import { Empty, PageHeader, Panel } from '@/components/ui/Spread';

type SocialTab = 'feed' | 'readers';

/**
 * The reading room.
 *
 * A feed is only worth having when it is small and true: the readers you tether,
 * the sessions they actually finished, and one spark to say you saw it. The room
 * is a spread — the feed on the page, your table in the margin.
 */
export function SocialView() {
  const {
    user,
    readers,
    activityFeed,
    mySocialProfile,
    toggleFollowReader,
    toggleSparkEvent,
    refreshSocialAndDuels,
    setSelectedReaderUsername,
    openSessionFlow,
    setActiveView,
    notify,
  } = useBooklit();

  const [tab, setTab] = useState<SocialTab>('feed');
  const [readerSearch, setReaderSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [matches, setMatches] = useState<DiscoveredReader[]>([]);
  const [tasteLine, setTasteLine] = useState<string>('');

  useEffect(() => {
    let alive = true;
    fetchDiscovery(6).then((result) => {
      if (!alive || !result) return;
      setMatches(result.readers.filter((r) => !r.isFollowing).slice(0, 6));
      setTasteLine(result.taste.summary);
    });
    return () => {
      alive = false;
    };
  }, []);

  const tethered = useMemo(() => readers.filter((r) => r.isFollowing), [readers]);
  const suggested = useMemo(() => readers.filter((r) => !r.isFollowing).slice(0, 8), [readers]);

  const refresh = async () => {
    setRefreshing(true);
    await refreshSocialAndDuels(readerSearch).catch(() => {});
    setRefreshing(false);
  };

  const openReader = (username: string) => setSelectedReaderUsername(username);

  const tether = async (reader: {
    userId: string;
    username: string;
    isFollowing: boolean;
    isTethered?: boolean;
  }) => {
    haptic('light');
    notify(
      reader.isFollowing
        ? `Tether with @${reader.username} removed`
        : reader.isTethered
          ? `Tethered with @${reader.username}`
          : `Tether request sent to @${reader.username}`,
      'success'
    );
    await toggleFollowReader(reader.userId);
  };

  const spark = (eventId: string, sparked: boolean) => {
    haptic(sparked ? 'light' : 'success');
    toggleSparkEvent(eventId);
  };

  const timeAgo = (iso: string) => {
    try {
      return formatDistanceToNow(new Date(iso), { addSuffix: false })
        .replace('about ', '')
        .replace(' minutes', 'm')
        .replace(' minute', 'm')
        .replace(' hours', 'h')
        .replace(' hour', 'h')
        .replace(' days', 'd')
        .replace(' day', 'd')
        .replace(' seconds', 's')
        .replace(' second', 's');
    } catch {
      return '';
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        folio="05"
        kicker="Readers"
        title="The reading room"
        lede="Verified sessions from the people you tether — nobody else's highlight reel."
        actions={
          <>
            <button
              type="button"
              onClick={refresh}
              className="btn-ghost !p-2.5"
              aria-label="Refresh the room"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => setActiveView('live_watch')}
              className="btn-ghost"
            >
              <Radio className="w-3.5 h-3.5" aria-hidden="true" />
              Live rooms
            </button>
          </>
        }
      />

      <div
        className="flex items-center gap-5 border-b border-[color:var(--rule)]"
        role="tablist"
        aria-label="Room view"
      >
        {(
          [
            { id: 'feed' as SocialTab, label: 'Activity', icon: Activity },
            { id: 'readers' as SocialTab, label: 'Readers', icon: Users },
          ] satisfies {
            id: SocialTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
          }[]
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`relative flex items-center gap-1.5 pb-2 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
                active
                  ? 'text-[color:var(--ink)] font-semibold'
                  : 'text-[color:var(--ink-mute)] hover:text-[color:var(--ink-soft)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {item.label}
              {active && (
                <span
                  className="absolute -bottom-px inset-x-0 h-[2px] bg-[color:var(--accent)]"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {tab === 'feed' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* The feed: a ruled timeline, not a card wall */}
          <div className="lg:col-span-8 min-w-0">
            {activityFeed.length === 0 ? (
              <Empty
                icon={<Activity className="w-6 h-6" aria-hidden="true" />}
                title="The room is quiet"
                note="verified sessions, challenge launches and duels land here."
                action={
                  <button type="button" onClick={() => openSessionFlow()} className="btn-ink">
                    Start a session
                  </button>
                }
              />
            ) : (
              <ol className="relative border-l border-[color:var(--rule-strong)] ml-1.5">
                {activityFeed.slice(0, 25).map((ev) => {
                  const trusted = typeof ev.trustScore === 'number' && ev.trustScore >= 900;
                  return (
                    <li key={ev.id} className="relative pl-5 pb-5 last:pb-0">
                      <span
                        className={`absolute -left-[4.5px] top-1.5 w-2 h-2 rounded-full border ${
                          trusted
                            ? 'bg-[color:var(--accent)] border-[color:var(--accent-deep)]'
                            : 'bg-[color:var(--paper)] border-[color:var(--rule-strong)]'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="flex items-start justify-between gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => openReader(ev.actorUsername)}
                          className="flex items-center gap-2 min-w-0 group"
                        >
                          <span className="grid place-items-center w-7 h-7 rounded-[3px] bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)] text-[10px] font-bold shrink-0">
                            {ev.actorUsername.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="text-[12.5px] font-semibold truncate group-hover:underline">
                                @{ev.actorUsername}
                              </span>
                              {trusted && (
                                <ShieldCheck
                                  className="w-3 h-3 text-[color:var(--accent)] shrink-0"
                                  aria-label="Verified reader"
                                />
                              )}
                            </span>
                            <span className="block font-mono text-[9px] uppercase tracking-[0.06em] text-[color:var(--ink-mute)]">
                              {timeAgo(ev.createdAt)} ago
                              {typeof ev.trustScore === 'number'
                                ? ` · honest ${ev.trustScore}`
                                : ''}
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => spark(ev.id, Boolean(ev.sparkedByMe))}
                          aria-pressed={Boolean(ev.sparkedByMe)}
                          aria-label={ev.sparkedByMe ? 'Remove spark' : 'Spark this activity'}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 border font-mono text-[10px] tnum shrink-0 transition-colors ${
                            ev.sparkedByMe
                              ? 'border-signal-warn/50 text-signal-warn bg-signal-warn/5'
                              : 'border-[color:var(--rule)] text-[color:var(--ink-mute)] hover:border-[color:var(--rule-strong)]'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          {ev.sparkCount ?? 0}
                        </button>
                      </div>

                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-[color:var(--ink-soft)]">
                        {ev.summary}
                      </p>
                      {ev.why && (
                        <p className="mt-1 inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.06em] text-[color:var(--accent)]">
                          <Compass className="w-3 h-3" aria-hidden="true" />
                          {ev.why}
                          {typeof ev.matchScore === 'number' && ev.matchScore > 0
                            ? ` · ${ev.matchScore}% match`
                            : ''}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          {/* Your table */}
          <aside className="lg:col-span-4 space-y-6 min-w-0">
            <Panel title="At your table" bodyClassName="py-1">
              <button
                type="button"
                onClick={() => user && openReader(user.username)}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-[color:var(--sheet-2)]/50"
              >
                <span className="grid place-items-center w-7 h-7 rounded-[3px] bg-[color:var(--accent)] text-[color:var(--on-accent)] text-[10px] font-bold shrink-0">
                  {(mySocialProfile?.displayName ?? user?.display_name ?? 'Y')
                    .slice(0, 1)
                    .toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-semibold truncate">You</span>
                  <span className="block text-[10px] text-[color:var(--ink-mute)] truncate">
                    @{user?.username}
                  </span>
                </span>
              </button>
              <div className="border-t border-[color:var(--rule)]" />
              {tethered.length === 0 ? (
                <p className="px-3 py-3 hand text-[17px]">
                  an empty table — tether a reader or two.
                </p>
              ) : (
                tethered.slice(0, 6).map((r) => (
                  <button
                    key={r.userId}
                    type="button"
                    onClick={() => openReader(r.username)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-[color:var(--sheet-2)]/50 min-w-0"
                  >
                    <span className="grid place-items-center w-7 h-7 rounded-[3px] bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)] text-[10px] font-bold shrink-0">
                      {r.displayName.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11.5px] font-medium truncate">
                        {r.displayName}
                      </span>
                      <span className="block text-[9.5px] text-[color:var(--ink-mute)] truncate">
                        @{r.username} · {r.verifiedMinutesTotal}m
                      </span>
                    </span>
                  </button>
                ))
              )}
            </Panel>

            <Panel title="Readers like you" aside={
              <span className="hidden sm:block font-mono text-[9px] text-[color:var(--ink-mute)] uppercase tracking-[0.08em] truncate max-w-[52%]">
                {tasteLine || 'by taste'}
              </span>
            } bodyClassName="py-1">
              {matches.length === 0 ? (
                <p className="px-3 py-3 text-[11px] text-[color:var(--ink-mute)]">
                  Match suggestions appear once your shelf has a few books.
                </p>
              ) : (
                matches.slice(0, 4).map((reader) => (
                  <div
                    key={reader.userId}
                    className="flex items-center gap-2 px-3 py-2 min-w-0"
                  >
                    <span
                      className="relative grid place-items-center w-7 h-7 rounded-full shrink-0"
                      style={{
                        background: `conic-gradient(var(--accent) ${reader.score}%, var(--rule) 0)`,
                      }}
                      aria-hidden="true"
                    >
                      <span className="w-[22px] h-[22px] rounded-full bg-[color:var(--sheet)] grid place-items-center text-[9px] font-bold">
                        {reader.displayName.slice(0, 1).toUpperCase()}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => openReader(reader.username)}
                        className="block max-w-full truncate text-left text-[11.5px] font-medium hover:text-[color:var(--accent)]"
                      >
                        {reader.displayName}
                      </button>
                      <span className="block text-[9.5px] text-[color:var(--ink-mute)] truncate">
                        {reader.score}% match
                        {reader.sharedGenres[0]
                          ? ` · ${GENRE_META[reader.sharedGenres[0]]?.label}`
                          : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => tether({ ...reader, isFollowing: false })}
                      aria-label={`Tether with ${reader.displayName}`}
                      className="btn-quiet !p-1.5 shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </Panel>
          </aside>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 min-w-0 space-y-4">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-[color:var(--ink-mute)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="reader-search" className="sr-only">
                Find readers by name or username
              </label>
              <input
                id="reader-search"
                type="search"
                value={readerSearch}
                onChange={(e) => {
                  setReaderSearch(e.target.value);
                  refreshSocialAndDuels(e.target.value);
                }}
                placeholder="Find a reader by name or @username…"
                className="field !pl-8 !py-2.5"
              />
            </div>

            <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-[color:var(--ink-mute)]">
              <Users className="w-3 h-3" aria-hidden="true" />
              {readers.length} reader{readers.length === 1 ? '' : 's'}
              {tethered.length > 0 ? ` · ${tethered.length} tethered` : ''}
            </div>

            {readers.length === 0 ? (
              <Empty
                title="No readers found"
                note={
                  readerSearch.trim()
                    ? `nothing matches “${readerSearch.trim()}” — try fewer letters.`
                    : 'invite a friend and tether them here.'
                }
              />
            ) : (
              <div className="card-paper overflow-hidden">
                <div className="hidden md:grid grid-cols-[minmax(0,1fr)_80px_96px] items-center gap-3 px-4 py-2.5 border-b border-[color:var(--rule-strong)] font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
                  <span>Reader</span>
                  <span className="text-right">Minutes</span>
                  <span className="text-right">Tether</span>
                </div>
                <ul className="divide-y divide-[color:var(--rule)]">
                  {readers.map((r) => (
                    <li
                      key={r.userId}
                      className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_80px_96px] items-center gap-3 px-4 py-2.5 hover:bg-[color:var(--sheet-2)]/40 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => openReader(r.username)}
                        className="flex items-center gap-2.5 min-w-0 text-left"
                      >
                        <span className="grid place-items-center w-8 h-8 rounded-[3px] bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)] text-[11px] font-bold shrink-0">
                          {r.displayName.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="text-[12px] font-semibold truncate">
                              {r.displayName}
                            </span>
                            <span className="font-mono text-[8.5px] uppercase tracking-[0.06em] text-[color:var(--accent)] shrink-0">
                              {r.rankTitle}
                            </span>
                          </span>
                          <span className="block font-mono text-[9.5px] text-[color:var(--ink-mute)] truncate">
                            @{r.username} · {r.duelWins}W–{r.duelLosses}L
                            {typeof r.sparkCount === 'number' && r.sparkCount > 0
                              ? ` · ${r.sparkCount} sparks`
                              : ''}
                          </span>
                        </span>
                      </button>

                      <span className="hidden md:block text-right font-mono tnum text-[11px] text-[color:var(--ink-soft)]">
                        {r.verifiedMinutesTotal}m
                      </span>

                      <div className="text-right">
                        <button
                          type="button"
                          onClick={() => tether(r)}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold border transition-colors ${
                            r.isFollowing
                              ? 'border-[color:var(--rule)] text-[color:var(--ink-soft)]'
                              : 'border-[color:var(--accent)] text-[color:var(--accent)] hover:bg-[color:var(--accent-soft)]'
                          }`}
                        >
                          {r.isFollowing ? (
                            <>
                              <UserCheck className="w-3 h-3" aria-hidden="true" />
                              {r.isTethered ? 'Tethered' : 'Pending'}
                            </>
                          ) : (
                            <>
                              <UserPlus className="w-3 h-3" aria-hidden="true" />
                              Tether
                            </>
                          )}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 space-y-6 min-w-0">
            <Panel title="Suggested" bodyClassName="py-1">
              {suggested.length === 0 ? (
                <p className="px-3 py-3 text-[11px] text-[color:var(--ink-mute)]">
                  Everyone in the directory is already at your table.
                </p>
              ) : (
                suggested.slice(0, 5).map((r) => (
                  <div key={`sug-${r.userId}`} className="flex items-center gap-2 px-3 py-2">
                    <span className="grid place-items-center w-7 h-7 rounded-[3px] bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)] text-[10px] font-bold shrink-0">
                      {r.displayName.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => openReader(r.username)}
                        className="block max-w-full truncate text-left text-[11.5px] font-medium hover:text-[color:var(--accent)]"
                      >
                        {r.displayName}
                      </button>
                      <span className="block text-[9.5px] text-[color:var(--ink-mute)] truncate">
                        {r.rankTitle} · {r.verifiedMinutesTotal}m
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => tether(r)}
                      aria-label={`Tether with ${r.displayName}`}
                      className="btn-quiet !p-1.5 shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </Panel>

            <button
              type="button"
              onClick={() => setActiveView('live_watch')}
              className="w-full text-left card-paper p-4 flex items-center gap-3 hover:border-[color:var(--rule-strong)] transition-colors"
            >
              <Radio className="w-4 h-4 text-[color:var(--accent)] shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-semibold">Read together, live</span>
                <span className="block text-[10.5px] text-[color:var(--ink-mute)]">
                  Join a room with your tethers.
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[color:var(--ink-mute)]" aria-hidden="true" />
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
