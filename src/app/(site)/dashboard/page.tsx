import { Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Patang } from "@/components/patang";
import { EmptyState, PageHeader, ViewAllowance } from "@/components/ui";
import { Thumbnail, VideoList } from "@/components/video-list";
import { requireUser } from "@/lib/auth";
import { listVideos } from "@/lib/data/catalog";
import { getBookings, getLibrary, type OwnedVideo } from "@/lib/data/student";
import { formatClock, formatDateTime, formatDuration } from "@/lib/format";

export const metadata: Metadata = { title: "My dashboard" };

function LibraryRow({ item }: { item: OwnedVideo }) {
  const remaining = item.viewsAllowed - item.viewsUsed;
  const action = item.progress ? "Resume watching" : item.viewsUsed ? "Watch again" : "Start watching";
  return (
    <li className="reveal grid gap-5 border-b border-line p-5 last:border-b-0 sm:grid-cols-[13rem_1fr]">
      <Thumbnail video={item.video} sizes="(min-width: 640px) 13rem, 100vw" />
      <div className="flex flex-col">
        <p className="text-xs font-semibold text-muted">
          {item.video.category.code} · {formatDuration(item.video.durationSeconds)}
        </p>
        <h3 className="mt-1 text-lg font-bold">{item.video.title}</h3>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <ViewAllowance remaining={remaining} total={item.viewsAllowed} />
          <span className="text-sm text-muted">{item.viewsUsed} completed</span>
        </div>
        {item.progress && (
          <div className="mt-3 max-w-sm">
            <div
              role="progressbar" aria-label="Watched in this viewing" aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={item.progress.watchedPercent} className="relative h-1.5 bg-line"
            >
              <div className="h-full bg-lagoon" style={{ width: `${item.progress.watchedPercent}%` }} />
              {/* the kite flies at the end of the line, to show how far along this viewing is */}
              <span aria-hidden className="progress-kite absolute -top-4 -ml-3" style={{ left: `${Math.min(item.progress.watchedPercent, 97)}%` }}>
                <Patang className="h-7 w-6 rotate-12" />
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {item.progress.watchedPercent}% watched · paused at {formatClock(item.progress.positionSeconds)}
            </p>
          </div>
        )}
        <div className="mt-4">
          {remaining > 0 ? (
            <Link href={`/videos/${item.video.slug}/watch`} className="btn btn-accent btn-sm">
              <Play aria-hidden size={15} /> {action}
            </Link>
          ) : (
            <p className="text-sm font-medium text-muted">
              Both viewings are complete.{" "}
              <Link href={`/videos/${item.video.slug}`} className="text-link">Video details</Link>
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

export default async function DashboardPage() {
  const viewer = await requireUser();
  const [library, bookings, catalogue] = await Promise.all([
    getLibrary(viewer.id), getBookings(viewer.id), listVideos(),
  ]);
  const owned = new Set(library.map((item) => item.video.id));
  const notOwned = catalogue.videos.filter((video) => !owned.has(video.id)).slice(0, 4);
  const upcoming = bookings
    .filter((b) => b.status === "confirmed" && !b.slotCancelled && new Date(b.endsAt) > new Date())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const viewsLeft = library.reduce((sum, item) => sum + item.viewsAllowed - item.viewsUsed, 0);
  const completed = library.reduce((sum, item) => sum + item.viewsUsed, 0);

  return (
    <>
      <PageHeader
        title={`Welcome, ${viewer.fullName.split(" ")[0] || "student"}`}
        intro={
          upcoming ? (
            <>
              Your next counselling session is <strong className="text-brand">{upcoming.title}</strong> on{" "}
              {formatDateTime(upcoming.startsAt)}. <Link href="/dashboard/bookings" className="font-semibold text-brand underline underline-offset-4">View booking</Link>
            </>
          ) : "Your videos, remaining viewings and bookings are all here."
        }
      />
      <div className="container-page space-y-14 py-10">
        <section aria-labelledby="library">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="library" className="text-xl font-extrabold">Purchased Videos</h2>
            <dl className="flex gap-6 text-sm">
              {[["Videos", library.length], ["Views left", viewsLeft], ["Views completed", completed]].map(([label, value]) => (
                <div key={label} className="flex items-baseline gap-2">
                  <dd className="order-first font-display text-lg font-extrabold text-brand">{value}</dd>
                  <dt className="text-muted">{label}</dt>
                </div>
              ))}
            </dl>
          </div>
          <div className="mt-5">
            {library.length ? (
              <ul className="panel">{library.map((item) => <LibraryRow key={item.purchaseId} item={item} />)}</ul>
            ) : (
              <EmptyState
                title="You haven’t purchased a video yet"
                action={<Link href="/programmes" className="btn btn-primary">Browse programmes</Link>}
              >
                Once a payment is verified, the video appears here with two viewings.
              </EmptyState>
            )}
          </div>
        </section>

        {notOwned.length > 0 && (
          <section aria-labelledby="more">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <h2 id="more" className="text-xl font-extrabold">Not Yet Purchased</h2>
              <Link href="/programmes" className="text-link text-sm">All programmes</Link>
            </div>
            <VideoList videos={notOwned} />
          </section>
        )}
      </div>
    </>
  );
}
