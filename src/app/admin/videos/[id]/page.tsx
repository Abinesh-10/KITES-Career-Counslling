import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteVideo, setPublished } from "@/app/actions/admin-videos";
import { AdminPage } from "@/components/admin-ui";
import { ActionForm, SubmitButton } from "@/components/form";
import { Notice, StatusBadge } from "@/components/ui";
import { VideoForm } from "@/components/video-form";
import { ProcessingStatus, VideoUploader } from "@/components/video-uploader";
import { adminDb, must } from "@/lib/data/admin";
import { isBunnyConfigured } from "@/lib/env.server";
import { uuidField } from "@/lib/forms";
import { formatDuration } from "@/lib/format";

export const metadata: Metadata = { title: "Edit video" };

export default async function EditVideo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const db = await adminDb();
  const [videoResult, categoryResult] = await Promise.all([
    db.from("videos").select("*").eq("id", id).maybeSingle(),
    db.from("categories").select("id, name").order("sort_order"),
  ]);
  if (videoResult.error) throw new Error("Could not load the video.");
  const video = videoResult.data;
  if (!video) notFound();
  const categories = must(categoryResult);
  const bunny = isBunnyConfigured();

  return (
    <AdminPage title={video.title} actions={<Link href="/admin/videos" className="btn btn-outline btn-sm">All videos</Link>}>
      {video.archived_at && (
        <Notice tone="warn" className="mb-6">This video is archived. It is not on sale, and existing buyers keep access.</Notice>
      )}
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section>
          <h2 className="mb-4 text-lg font-bold">Details</h2>
          <VideoForm
            categories={categories}
            video={{
              id: video.id, title: video.title, description: video.description, categoryId: video.category_id,
              pricePaise: video.price_paise, isFeatured: video.is_featured, previewEnabled: video.preview_enabled,
              hasThumbnail: Boolean(video.thumbnail_path),
            }}
          />
        </section>

        {!video.archived_at && (
          <div className="space-y-6">
            <section className="panel space-y-4 p-5">
              <h2 className="text-lg font-bold">Video file</h2>
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <StatusBadge status={video.upload_status} />
                {video.duration_seconds && <span>{formatDuration(video.duration_seconds)}</span>}
              </p>
              {!bunny && <Notice tone="warn">Add the Bunny Stream settings on the server to enable uploads.</Notice>}
              {video.upload_status === "processing" && bunny && <ProcessingStatus videoId={video.id} />}
              {video.upload_status === "uploading" && (
                <p className="hint">If an upload was interrupted, choose the file again to retry.</p>
              )}
              {bunny && (
                <VideoUploader
                  videoId={video.id} kind="main"
                  label={video.upload_status === "ready" ? "Replace the video file" : "Choose the video file"}
                  confirm={video.upload_status === "ready" ? "Replacing the file takes the video off sale and pauses playback for buyers until processing finishes. Continue?" : undefined}
                />
              )}
            </section>

            {video.preview_enabled && bunny && (
              <section className="panel space-y-3 p-5">
                <h2 className="text-lg font-bold">Free preview clip</h2>
                <p className="hint">{video.preview_bunny_video_id ? "A preview clip has been uploaded." : "No preview clip yet."} Anyone can watch this clip, so upload only a short excerpt, never the full video.</p>
                <VideoUploader videoId={video.id} kind="preview" label="Choose a preview clip" />
              </section>
            )}

            <section className="panel space-y-4 p-5">
              <h2 className="text-lg font-bold">Listing</h2>
              <p className="text-sm text-muted">{video.is_published ? "On sale and visible to everyone." : "Hidden from the public catalogue."}</p>
              <ActionForm action={setPublished} className="space-y-3">
                <input type="hidden" name="id" value={video.id} />
                <input type="hidden" name="publish" value={String(!video.is_published)} />
                <SubmitButton className={video.is_published ? "btn btn-outline" : "btn btn-accent"}>
                  {video.is_published ? "Unpublish" : "Publish"}
                </SubmitButton>
              </ActionForm>
              <ActionForm
                action={deleteVideo} className="space-y-3 border-t border-line pt-4"
                confirm="Delete this video? If anyone has tried to buy it, it is archived instead. Otherwise it is permanently removed, including its files on Bunny."
              >
                <input type="hidden" name="id" value={video.id} />
                <SubmitButton className="btn btn-danger btn-sm">Delete video</SubmitButton>
              </ActionForm>
            </section>
          </div>
        )}
      </div>
    </AdminPage>
  );
}
