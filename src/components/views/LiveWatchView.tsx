'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Plus, Radio, Users, X } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { LiveWatchSession } from '@/lib/types';
import { Empty, PageHeader, Panel } from '@/components/ui/Spread';
import { useDialog } from '@/lib/useDialog';

/**
 * Live rooms — tables in the reading room.
 *
 * A room is a table: who is sitting at it, how long they have read, and a code
 * to pull up a chair. Presence only — no camera, no microphone broadcast.
 */
export function LiveWatchView() {
  const { user, openSessionFlow } = useBooklit();
  const [rooms, setRooms] = useState<LiveWatchSession[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [targetMinutes, setTargetMinutes] = useState(30);
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const dialogRef = useDialog(createOpen, () => setCreateOpen(false));

  const loadRooms = useCallback(async () => {
    try {
      const res = await fetch('/api/live-watch', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setRooms(data.rooms ?? []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadRooms();
    const timer = window.setInterval(loadRooms, 6000);
    return () => window.clearInterval(timer);
  }, [loadRooms]);

  if (!user) return null;

  const createRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const res = await fetch('/api/live-watch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', title: title.trim(), targetMinutes }),
    });
    if (res.ok) {
      setTitle('');
      setCreateOpen(false);
      await loadRooms();
    }
  };

  const joinRoomByCode = async (roomCode: string) => {
    if (!roomCode.trim()) return;
    const res = await fetch('/api/live-watch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'join', roomCode: roomCode.trim() }),
    });
    if (res.ok) {
      setJoinCode('');
      await loadRooms();
    }
  };

  const completeRoom = async (roomCode: string) => {
    await fetch('/api/live-watch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'complete', roomCode }),
    });
    await loadRooms();
  };

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        folio="10"
        kicker="Read together"
        title="Live rooms"
        lede="Silent co-reading rooms: presence only, no camera or microphone broadcast."
        actions={
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-ink">
            <Plus className="w-4 h-4" aria-hidden="true" />
            Host a room
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 min-w-0 space-y-4">
          {rooms.length === 0 ? (
            <Empty
              icon={<Radio className="w-6 h-6" aria-hidden="true" />}
              title="No rooms open right now"
              note="host a silent sprint and read alongside your tethers."
              action={
                <button type="button" onClick={() => setCreateOpen(true)} className="btn-ghost">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Host a room
                </button>
              }
            />
          ) : (
            <div className="card-paper overflow-hidden">
              <div className="hidden md:grid grid-cols-[minmax(0,1fr)_120px_100px] items-center gap-3 px-4 py-2.5 border-b border-[color:var(--rule-strong)] font-mono text-[9px] uppercase tracking-[0.14em] text-[color:var(--ink-mute)]">
                <span>Room</span>
                <span>At the table</span>
                <span className="text-right">Enter</span>
              </div>
              <ul className="divide-y divide-[color:var(--rule)]">
                {rooms.map((rm) => {
                  const inside = rm.participants.some((p) => p.userId === user.id);
                  const isHost = rm.host_user_id === user.id;
                  return (
                    <li key={rm.id} className="px-4 py-3.5 min-w-0">
                      <div className="grid md:grid-cols-[minmax(0,1fr)_120px_100px] md:items-center gap-x-3 gap-y-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-[color:var(--accent)] shrink-0" aria-hidden="true" />
                            <h3 className="font-display text-[15px] font-semibold truncate">
                              {rm.title}
                            </h3>
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[color:var(--ink-mute)]">
                            <span>{rm.target_minutes}m sprint</span>
                            <button
                              type="button"
                              onClick={async () => {
                                await navigator.clipboard.writeText(rm.room_code);
                                setCopiedCode(rm.room_code);
                                setTimeout(() => setCopiedCode(null), 2000);
                              }}
                              className="inline-flex items-center gap-1 border border-[color:var(--rule)] px-1.5 py-0.5 hover:border-[color:var(--rule-strong)]"
                              title="Copy room code"
                            >
                              {copiedCode === rm.room_code ? (
                                <Check className="w-2.5 h-2.5 text-[color:var(--accent)]" aria-hidden="true" />
                              ) : (
                                <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                              )}
                              {rm.room_code}
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 min-w-0">
                          {rm.participants.slice(0, 5).map((p) => (
                            <span
                              key={p.userId}
                              title={`${p.displayName} · ${p.verifiedMinutesInRoom}m`}
                              className="grid place-items-center w-6 h-6 rounded-[3px] bg-[color:var(--accent-soft)] text-[color:var(--accent-deep)] font-mono text-[9px] font-bold shrink-0"
                            >
                              {p.displayName.slice(0, 1).toUpperCase()}
                            </span>
                          ))}
                          <span className="flex items-center gap-1 font-mono text-[9.5px] text-[color:var(--ink-mute)] ml-0.5">
                            <Users className="w-3 h-3" aria-hidden="true" />
                            {rm.participants.length}
                          </span>
                        </div>

                        <div className="flex items-center justify-start md:justify-end gap-2">
                          {inside ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openSessionFlow()}
                                className="btn-ink !py-1.5 !px-2.5 !text-[11px]"
                              >
                                Start
                              </button>
                              {isHost && (
                                <button
                                  type="button"
                                  onClick={() => completeRoom(rm.room_code)}
                                  className="btn-quiet !text-[10.5px]"
                                >
                                  End
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => joinRoomByCode(rm.room_code)}
                              className="btn-ghost !py-1.5 !px-2.5 !text-[11px]"
                            >
                              Join
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <aside className="lg:col-span-4 space-y-6 min-w-0">
          <Panel title="Join with a code" bodyClassName="px-4 py-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                joinRoomByCode(joinCode);
              }}
              className="flex items-center gap-2"
            >
              <KeyRound className="w-4 h-4 text-[color:var(--ink-mute)] shrink-0" aria-hidden="true" />
              <label htmlFor="room-code" className="sr-only">
                Room code
              </label>
              <input
                id="room-code"
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="RM-4K9A"
                className="field !py-1.5 !text-[12px] font-mono uppercase"
              />
              <button type="submit" className="btn-ghost !py-2 shrink-0">
                Join
              </button>
            </form>
            <p className="mt-2 text-[10.5px] leading-snug text-[color:var(--ink-mute)]">
              Codes are shared by the host. Everyone reads quietly; only presence and verified
              minutes are shared.
            </p>
          </Panel>

          <Panel title="Room rules" bodyClassName="px-4 py-3">
            <ul className="space-y-2 text-[11px] leading-snug text-[color:var(--ink-soft)]">
              <li>Camera and microphone are never broadcast.</li>
              <li>Sessions count only while you are at the table.</li>
              <li>The host ends the room; minutes stay in your log.</li>
            </ul>
          </Panel>
        </aside>
      </div>

      {createOpen && (
        <div
          className="fixed inset-0 z-50 dialog-backdrop flex items-center justify-center p-4"
          onClick={() => setCreateOpen(false)}
        >
          <form
            ref={dialogRef as unknown as React.RefObject<HTMLFormElement>}
            role="dialog"
            aria-modal="true"
            aria-labelledby="host-room-title"
            onClick={(event) => event.stopPropagation()}
            onSubmit={createRoom}
            className="w-full max-w-sm rounded-[6px] card-paper p-5 space-y-4 anim-rise"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="host-room-title" className="font-display text-[17px] font-semibold">
                Host a silent room
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close"
                className="btn-quiet !p-1.5"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div>
              <label className="label-ink" htmlFor="room-title">
                Room name *
              </label>
              <input
                id="room-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Evening 30-minute sprint"
                className="field"
              />
            </div>

            <div>
              <label className="label-ink" htmlFor="room-minutes">
                Target duration (minutes)
              </label>
              <input
                id="room-minutes"
                type="number"
                min={10}
                max={180}
                value={targetMinutes}
                onChange={(e) => setTargetMinutes(Number(e.target.value) || 30)}
                className="field font-mono"
              />
            </div>

            <button type="submit" className="btn-ink w-full">
              Start the room
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
