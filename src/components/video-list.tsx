import { ArrowRight, Lock, Play, PlayCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Patang } from "@/components/patang";
import { ViewAllowance } from "@/components/ui";
import type { VideoSummary } from "@/lib/data/catalog";
import { formatDuration, formatPrice } from "@/lib/format";

export type Ownership = Map<string, { remaining: number; canRepurchase: boolean }>;

/** Poster colours by stream, used when a video has no thumbnail image. */
const POSTERS: Record<string, string> = {
  pcm: "bg-brand text-white",
  pcb: "bg-coral text-brand-dark",
  designing: "bg-gold text-brand-dark",
};

export function Thumbnail({
  video, sizes, priority = false, access,
}: { video: VideoSummary; sizes: string; priority?: boolean; access?: "locked" | "unlocked" }) {
  return (
    <div className={`relative aspect-video w-full overflow-hidden rounded-[3px] transition-shadow duration-300 group-hover:shadow-[0_16px_28px_-16px_rgb(14_74_77/0.65)] ${POSTERS[video.category.slug] ?? "bg-brand-dark text-white"}`}>
      {video.thumbnailUrl ? (
        <Image src={video.thumbnailUrl} alt="" fill sizes={sizes} priority={priority} className="object-cover" />
      ) : (
        <div aria-hidden className="h-full p-5">
          <span className="font-display text-5xl font-extrabold leading-none tracking-tight">{video.category.code}</span>
          <span className="mt-2 block max-w-[65%] text-sm font-bold leading-5">{video.category.name}</span>
          <Patang onDark className="thumb-kite absolute -right-3 bottom-1 h-[72%] w-auto rotate-[18deg] drop-shadow-lg" />
        </div>
      )}
      {access && (
        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-brand-dark px-3 py-1.5 text-xs font-bold text-white">
          {access === "locked" ? <Lock aria-hidden size={13} /> : <Play aria-hidden size={13} />}
          {access === "locked" ? "Unlocks after payment" : "Ready to watch"}
        </span>
      )}
    </div>
  );
}

/** A price shaped like a tag on a string. */
export function PriceTag({ paise, className = "" }: { paise: number; className?: string }) {
  return (
    <span
      className={`relative inline-block bg-brand py-2 pl-8 pr-4 font-display text-xl font-extrabold text-white [clip-path:polygon(14px_0,100%_0,100%_100%,14px_100%,0_50%)] ${className}`}
    >
      <span aria-hidden className="absolute left-3.5 top-1/2 size-2 -translate-y-1/2 rounded-full bg-paper" />
      {formatPrice(paise)}
    </span>
  );
}

export function VideoList({ videos, owned }: { videos: VideoSummary[]; owned?: Ownership }) {
  return (
    <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
      {videos.map((video) => {
        const mine = owned?.get(video.id);
        return (
          <li key={video.id} className="reveal group relative flex flex-col">
            <Thumbnail
              video={video} sizes="(min-width: 1024px) 22rem, (min-width: 640px) 45vw, 100vw"
              access={mine && mine.remaining > 0 ? "unlocked" : "locked"}
            />
            <p className="mt-4 text-sm font-bold text-muted">
              {video.category.code} · {formatDuration(video.durationSeconds)}
              {video.isSample && <span className="ml-2 rounded-sm bg-warn-wash px-1.5 py-0.5 text-xs text-warn">Sample</span>}
            </p>
            <h3 className="mt-1 text-xl font-extrabold leading-snug">
              <Link href={`/videos/${video.slug}`} className="after:absolute after:inset-0 group-hover:text-lagoon">
                {video.title}
              </Link>
            </h3>
            <p className="mt-2 line-clamp-3 text-sm leading-6 text-muted">{video.description}</p>
            {video.previewEnabled && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-lagoon">
                <PlayCircle aria-hidden size={15} /> Free preview available
              </p>
            )}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
              {mine ? <ViewAllowance remaining={mine.remaining} total={Math.max(2, mine.remaining)} /> : <PriceTag paise={video.pricePaise} />}
              <span aria-hidden className="inline-flex items-center gap-1.5 text-sm font-bold text-lagoon">
                {mine ? "Open" : "View details"} <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
