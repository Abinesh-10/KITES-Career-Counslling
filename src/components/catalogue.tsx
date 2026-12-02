import Link from "next/link";
import { ProgrammesTabs } from "@/components/programmes-tabs";
import { EmptyState, Notice, PageHeader } from "@/components/ui";
import { VideoList } from "@/components/video-list";
import { requireUser } from "@/lib/auth";
import { getOwnedVideos, listVideos } from "@/lib/data/catalog";
import type { Category } from "@/lib/data/categories";

/** Extra positioning for the two flagship programmes, from the client brief. */
const PROGRAMME_TITLES: Record<string, string> = {
  pcm: "PCM career exploration: beyond engineering",
  pcb: "PCB career exploration: beyond MBBS",
};

export async function Catalogue({ category, categories }: { category?: Category; categories: Category[] }) {
  // the videos are for signed-in students; anyone else is asked to sign in and then brought back here
  const viewer = await requireUser(category ? `/programmes/${category.slug}` : "/programmes");
  const [catalogue, owned] = await Promise.all([
    listVideos({ categorySlug: category?.slug }),
    getOwnedVideos(viewer.id),
  ]);
  return (
    <>
      <PageHeader
        title={category ? PROGRAMME_TITLES[category.slug] ?? category.name : "Explore your options by video"}
        intro={category ? category.summary : "Pick your stream. Each video is priced individually and includes two complete viewings."}
        actions={category
          ? <Link href="/counselling" className="btn btn-outline">Book counselling</Link>
          : <Link href="/explore-careers" className="btn btn-outline">Explore careers by stream</Link>}
      />
      <ProgrammesTabs categories={categories} current={category?.slug ?? "all"} />
      <div className="container-page py-8 sm:py-10">
        {catalogue.error && <Notice tone="error">The videos couldn’t be loaded. Please refresh in a moment.</Notice>}
        {!catalogue.error && catalogue.videos.length === 0 && (
          <EmptyState
            title="No videos published here yet"
            action={<Link href="/counselling" className="btn btn-outline">See counselling sessions</Link>}
          >
            New videos appear here as soon as KITES publishes them.
          </EmptyState>
        )}
        {catalogue.videos.some((v) => v.isSample) && (
          <Notice className="mb-8">
            These are sample listings showing how videos and prices will appear. They contain no video yet and can’t be bought.
          </Notice>
        )}
        {catalogue.videos.length > 0 && (
          <>
            <p className="mb-4 text-sm text-muted">
              {catalogue.videos.length} {catalogue.videos.length === 1 ? "video" : "videos"}
            </p>
            <h2 className="sr-only">Available videos</h2>
            <VideoList videos={catalogue.videos} owned={owned} />
          </>
        )}
      </div>
    </>
  );
}
