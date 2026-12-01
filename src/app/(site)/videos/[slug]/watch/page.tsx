import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Player } from "@/components/player";
import { EmptyState, ViewAllowance } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getVideoBySlug } from "@/lib/data/catalog";
import { getLibrary } from "@/lib/data/student";

export const metadata: Metadata = { title: "Watch", robots: { index: false } };

export default async function WatchPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await requireUser(`/videos/${slug}/watch`);
  const video = await getVideoBySlug(slug);
  if (!video) notFound();

  const purchases = (await getLibrary(viewer.id)).filter((item) => item.video.id === video.id);
  if (!purchases.length) redirect(`/videos/${slug}`);
  const current = purchases.find((p) => p.viewsUsed < p.viewsAllowed);

  return (
    <div className="container-page max-w-4xl py-8">
      <Link href="/dashboard" className="text-link inline-block py-2 text-sm">← My videos</Link>
      <h1 className="mb-2 mt-3 text-2xl font-extrabold sm:text-3xl">{video.title}</h1>
      <div className="mb-5">
        <ViewAllowance
          remaining={current ? current.viewsAllowed - current.viewsUsed : 0}
          total={current?.viewsAllowed ?? purchases[0].viewsAllowed}
        />
      </div>
      {current ? (
        <Player
          videoId={video.id}
          title={video.title}
          hasUnfinishedViewing={Boolean(current.progress)}
          nextViewNumber={current.viewsUsed + 1}
          viewsAllowed={current.viewsAllowed}
        />
      ) : (
        <EmptyState
          title="You’ve completed both viewings"
          action={<Link href={`/videos/${slug}`} className="btn btn-outline">Video details</Link>}
        >
          Playback is now closed for this purchase. If you need to watch it again, contact KITES.
        </EmptyState>
      )}
      <p className="hint mt-6">
        Your place is saved as you watch. A viewing counts only once most of the video has actually been played.{" "}
        <Link href="/how-it-works" className="text-link">Viewing rules</Link>
      </p>
    </div>
  );
}
