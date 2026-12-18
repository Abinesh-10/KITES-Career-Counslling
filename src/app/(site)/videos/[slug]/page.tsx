import { PlayCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckoutButton } from "@/components/checkout-button";
import { Notice, ViewAllowance } from "@/components/ui";
import { UpiPay } from "@/components/upi-pay";
import { Thumbnail } from "@/components/video-list";
import { getViewer } from "@/lib/auth";
import { signedEmbedUrl } from "@/lib/bunny";
import { getOwnedVideos, getVideoBySlug } from "@/lib/data/catalog";
import { getUpiSettings } from "@/lib/data/upi";
import { isAdminDbConfigured, isBunnyConfigured, isRazorpayConfigured } from "@/lib/env.server";
import { formatDuration, formatPrice } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ preview?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const video = await getVideoBySlug((await params).slug);
  return video ? { title: video.title, description: video.description.slice(0, 155) } : { title: "Video" };
}

/** Only the separate preview clip is ever signed here, never the paid video. */
async function previewUrl(videoId: string) {
  if (!isBunnyConfigured() || !isAdminDbConfigured()) return null;
  const { data } = await createAdminClient()
    .from("videos").select("preview_bunny_video_id, preview_enabled").eq("id", videoId).maybeSingle();
  return data?.preview_enabled && data.preview_bunny_video_id
    ? signedEmbedUrl(data.preview_bunny_video_id, 60 * 60)
    : null;
}

export default async function VideoPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const [video, viewer] = await Promise.all([getVideoBySlug(slug), getViewer()]);
  if (!video) notFound();

  const [upi, ownedVideos] = viewer ? await Promise.all([getUpiSettings(), getOwnedVideos(viewer.id)]) : [null, null];
  const owned = ownedVideos?.get(video.id);
  const wantsPreview = (await searchParams).preview === "1" && video.previewEnabled;
  const preview = wantsPreview ? await previewUrl(video.id) : null;
  const loginHref = `/login?next=${encodeURIComponent(`/videos/${slug}`)}`;
  const canBuy = video.isPublished && (!owned || owned.canRepurchase);

  return (
    <div className="container-page py-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-muted">
        <Link href="/programmes" className="text-link inline-block py-1">Programmes</Link>
        <span aria-hidden> / </span>
        <Link href={`/programmes/${video.category.slug}`} className="text-link inline-block py-1">{video.category.code}</Link>
      </nav>

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div>
          {preview ? (
            <div className="relative aspect-video overflow-hidden rounded-sm bg-brand-dark">
              <iframe src={preview} title={`Preview: ${video.title}`} className="absolute inset-0 size-full border-0" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
            </div>
          ) : (
            <Thumbnail
              video={video} sizes="(min-width: 1024px) 46rem, 100vw" priority
              access={owned && owned.remaining > 0 ? "unlocked" : "locked"}
            />
          )}
          {video.previewEnabled && !wantsPreview && (
            <Link href={`/videos/${slug}?preview=1`} scroll={false} className="btn btn-outline btn-sm mt-3">
              <PlayCircle aria-hidden size={16} /> Watch free preview
            </Link>
          )}
          {wantsPreview && !preview && <Notice tone="warn" className="mt-3">The preview isn’t available right now.</Notice>}
        </div>

        {/* On phones the price sits directly under the video */}
        <aside className="lg:row-span-2">
          <div className="panel border-t-[3px] border-t-brand p-6 lg:sticky lg:top-24">
            {owned ? (
              <>
                <p className="text-sm font-bold text-lagoon">You own this video</p>
                <div className="mt-3"><ViewAllowance remaining={owned.remaining} total={Math.max(2, owned.remaining)} /></div>
                {owned.remaining > 0 ? (
                  <Link href={`/videos/${slug}/watch`} className="btn btn-accent mt-5 w-full">Go to video</Link>
                ) : (
                  <p className="mt-4 text-sm leading-6 text-muted">You have completed both viewings, so playback is closed.</p>
                )}
              </>
            ) : null}

            {canBuy && (
              <div className={owned ? "mt-6 border-t border-line pt-5" : ""}>
                <p className="font-display text-3xl font-extrabold text-brand">{formatPrice(video.pricePaise)}</p>
                <p className="mb-5 mt-1 text-sm text-muted">
                  {owned ? "Kitez has enabled another purchase." : "One-time payment"}
                </p>
                {video.isSample ? (
                  <>
                    <button type="button" className="btn btn-primary w-full" disabled>Purchase not open yet</button>
                    <p className="mt-3 text-sm leading-6 text-muted">Sample listing. There is no video behind it, so it can’t be bought or played.</p>
                  </>
                ) : !viewer ? (
                  <>
                    <Link href={loginHref} className="btn btn-primary w-full">Log in to purchase</Link>
                    <p className="mt-3 text-center text-sm text-muted">
                      No account?{" "}
                      <Link href={`/register?next=${encodeURIComponent(`/videos/${slug}`)}`} className="text-link">Create one</Link>
                    </p>
                  </>
                ) : isRazorpayConfigured() && isAdminDbConfigured() ? (
                  <div className="space-y-3">
                    <CheckoutButton endpoint="/api/checkout/video" payload={{ videoId: video.id }}>
                      Purchase for {formatPrice(video.pricePaise)}
                    </CheckoutButton>
                    {upi && <UpiPay endpoint="/api/checkout/video" payload={{ videoId: video.id }} />}
                  </div>
                ) : upi ? (
                  <UpiPay endpoint="/api/checkout/video" payload={{ videoId: video.id }} primary>
                    Purchase by UPI for {formatPrice(video.pricePaise)}
                  </UpiPay>
                ) : (
                  <Notice tone="warn">Online payment isn’t available yet.</Notice>
                )}
                <ul className="mt-5 space-y-2 border-t border-line pt-5 text-sm leading-6 text-muted">
                  <li>Two complete viewings</li>
                  <li>No expiry date</li>
                  <li>Pause and resume without using a viewing</li>
                </ul>
                <Link href="/how-it-works" className="text-link mt-2 inline-block py-1 text-sm">Viewing rules</Link>
              </div>
            )}
          </div>
        </aside>

        <div>
          <p className="eyebrow">{video.category.name}</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight">{video.title}</h1>
          <p className="mt-2 text-sm text-muted">{formatDuration(video.durationSeconds)}</p>
          <div className="mt-6 max-w-2xl whitespace-pre-line break-words leading-7 text-ink/90">
            {video.description || "A description for this video will be added soon."}
          </div>
        </div>
      </div>
    </div>
  );
}
