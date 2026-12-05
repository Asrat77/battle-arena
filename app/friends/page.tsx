"use client";

// Friends: send a request by username or profile ID, answer incoming requests,
// see who is online, watch a friend who is in a match, remove via a Dialog.
// Inviting happens from a room (InviteSheet), so the list points at "Start a room".

import { useState } from "react";
import { Avatar3D } from "@/components/ui/Avatar3D";
import { Button, ButtonLink } from "@/components/ui/Button";
import { PresenceChip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { RecentlyPlayed } from "@/components/friends/RecentlyPlayed";
import { UserSearch } from "@/components/friends/UserSearch";
import { Icon3D } from "@/components/ui/Icon3D";
import { Dialog } from "@/components/ui/Overlay";
import { useToast } from "@/components/ui/Toast";
import { useSession } from "@/lib/session";
import { shortId } from "@/lib/usePlayerNames";
import { useFriendsList, type Friend } from "@/lib/useFriends";
import { Page } from "@/components/ui/Page";
import { CommunityTabs } from "@/components/shell/SectionTabs";

const ORDER = { online: 0, "in-match": 1, offline: 2 };

export default function FriendsPage() {
  const { profile } = useSession();
  const toast = useToast();
  const { friends, requests, request, accept, decline, cancel, remove } = useFriendsList();
  const [working, setWorking] = useState<string | null>(null);
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Friend | null>(null);
  const [busy, setBusy] = useState(false);

  if (!profile) {
    return (
      <EmptyState
        icon="handshake"
        title="Friends"
        action={
          <ButtonLink variant="act" href="/">
            Sign up to add friends
          </ButtonLink>
        }
      >
        Pick a name first, then send friend requests.
      </EmptyState>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = id.trim().toLowerCase();
    if (!target) return setError("Type a friend’s username or paste their profile ID.");
    setAdding(true);
    setError(null);
    const res = await request(target);
    setAdding(false);
    if ("error" in res) return setError(res.error);
    setId("");
    toast.show({
      icon: "check",
      body: res.status === "accepted" ? "You’re now friends." : "Request sent. They’ll see it next time they’re on.",
    });
  };

  const answer = async (id: string, action: (id: string) => Promise<string | null>) => {
    setWorking(id);
    const err = await action(id);
    setWorking(null);
    if (err) toast.show({ icon: "warning", tone: "warn", body: err });
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setBusy(true);
    const err = await remove(removing.profileId);
    setBusy(false);
    if (err) toast.show({ icon: "warning", tone: "warn", body: err });
    setRemoving(null);
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(profile.id);
      toast.show({ icon: "check", body: "Your ID is copied. Send it to a friend." });
    } catch {
      toast.show({ icon: "warning", tone: "warn", body: `Couldn’t copy. Your ID is ${profile.id}` });
    }
  };

  const relation = (pid: string) =>
    friends?.some((f) => f.profileId === pid)
      ? ("friend" as const)
      : requests.outgoing.some((r) => r.profileId === pid)
        ? ("sent" as const)
        : requests.incoming.some((r) => r.profileId === pid)
          ? ("incoming" as const)
          : ("none" as const);

  const addById = async (pid: string) => {
    const res = await request(pid);
    if ("error" in res) return res.error;
    toast.show({ icon: "check", body: res.status === "accepted" ? "You’re now friends." : "Request sent." });
    return null;
  };

  const sorted = [...(friends ?? [])].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const online = sorted.filter((f) => f.status === "online").length;

  return (
    <Page width="wide" className="flex flex-col gap-4">
      <CommunityTabs />
      <h1 className="sr-only">Friends</h1>

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start lg:gap-8">
      <div className="flex flex-col gap-4 lg:sticky lg:top-4">
      <form onSubmit={submit} className="flex flex-col gap-3 rounded-card bg-sf p-4" noValidate>
        <UserSearch
          value={id}
          onChange={(v) => {
            setId(v);
            setError(null);
          }}
          error={error}
          relation={relation}
          onAdd={addById}
          hint={
            <>
              Your ID is{" "}
              <span className="mono" title={profile.id}>
                {shortId(profile.id)}
              </span>
            </>
          }
        />
        <div className="flex gap-2">
          <Button type="submit" variant="act" icon="plus" loading={adding} className="min-w-0 flex-1">
            Send request
          </Button>
          <Button onClick={copyId} icon="link" className="min-w-0 flex-1">
            Copy my ID
          </Button>
        </div>
      </form>

      {requests.incoming.length > 0 && (
        <section aria-label="Friend requests">
          <span className="eyebrow">Requests · {requests.incoming.length}</span>
          <ul>
            {requests.incoming.map((r) => (
              <li key={r.profileId} className="flex items-center gap-3 border-t border-line py-3">
                <Avatar3D id={r.profileId} />
                <b className="min-w-0 flex-1 truncate font-semibold">{r.name ?? "Player"}</b>
                <Button size="sm" onClick={() => answer(r.profileId, decline)} disabled={working === r.profileId}>
                  Decline
                </Button>
                <Button size="sm" variant="act" onClick={() => answer(r.profileId, accept)} loading={working === r.profileId}>
                  Accept
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {requests.outgoing.length > 0 && (
        <section aria-label="Sent requests">
          <span className="eyebrow">Waiting for an answer · {requests.outgoing.length}</span>
          <ul>
            {requests.outgoing.map((r) => (
              <li key={r.profileId} className="flex items-center gap-3 border-t border-line py-3">
                <Avatar3D id={r.profileId} />
                <b className="min-w-0 flex-1 truncate font-semibold">{r.name ?? "Player"}</b>
                <Button size="sm" onClick={() => answer(r.profileId, cancel)} loading={working === r.profileId}>
                  Cancel
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      </div>

      <div className="min-w-0">
      {friends === null ? (
        <div className="flex justify-center py-8" role="status">
          <span className="spin h-6 w-6 text-ink-2" aria-label="Loading friends" />
        </div>
      ) : friends.length === 0 ? (
        <EmptyState icon="handshake" title="No friends yet">
          Send a friend request by username or profile ID. Once they accept, you can see when they’re online and invite them to a room.
        </EmptyState>
      ) : (
        <section aria-label="Your friends">
          <div className="flex items-center justify-between pb-1">
            <span className="eyebrow">
              {friends.length} {friends.length === 1 ? "friend" : "friends"} · {online} online
            </span>
            <ButtonLink size="sm" href="/r/new" icon="friends">
              Start a room
            </ButtonLink>
          </div>
          <ul>
            {sorted.map((f) => (
              <li key={f.profileId} className="flex items-center gap-3 border-t border-line py-3">
                <Avatar3D id={f.profileId} />
                <div className="min-w-0 flex-1">
                  <b className="mb-0.5 block truncate font-semibold">{f.name ?? "Player"}</b>
                  <PresenceChip status={f.status} />
                </div>
                {f.status === "in-match" && f.matchId && (
                  <ButtonLink size="sm" href={`/match/${f.matchId}`} icon="binoculars">
                    Watch
                  </ButtonLink>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${f.name ?? "friend"}`}
                  className="flex h-11 w-11 flex-none items-center justify-center rounded-[14px] hover:bg-sf-2"
                  onClick={() => setRemoving(f)}
                >
                  <Icon3D name="xmark" size={22} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <RecentlyPlayed meId={profile.id} relation={relation} onAdd={addById} />
      </div>
      </div>

      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        icon="warning"
        title={`Remove ${removing?.name ?? "this friend"}?`}
        actions={
          <>
            <Button onClick={() => setRemoving(null)}>Keep</Button>
            <Button variant="bad" loading={busy} onClick={confirmRemove}>
              Remove
            </Button>
          </>
        }
      >
        They’ll be removed from your list too. You can send a new request any time.
      </Dialog>
    </Page>
  );
}
