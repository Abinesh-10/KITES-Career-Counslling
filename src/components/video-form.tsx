import { saveVideo } from "@/app/actions/admin-videos";
import { ActionForm, Checkbox, Field, SubmitButton } from "@/components/form";
import { MAX_THUMBNAIL_BYTES } from "@/lib/resources";

type Values = {
  id: string; title: string; description: string; categoryId: string; pricePaise: number;
  isFeatured: boolean; previewEnabled: boolean; hasThumbnail: boolean;
};

export function VideoForm({ categories, video }: { categories: { id: string; name: string }[]; video?: Values }) {
  return (
    <ActionForm action={saveVideo}>
      {video && <input type="hidden" name="id" value={video.id} />}
      <Field name="title" label="Title" defaultValue={video?.title} maxLength={160} required />
      <Field name="description" label="Description" as="textarea" defaultValue={video?.description} maxLength={5000} hint="Say what the video covers and who it is for." />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="categoryId" label="Category" as="select" defaultValue={video?.categoryId ?? ""} required>
          <option value="" disabled>Choose a category</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Field>
        <Field name="price" label="Price (₹)" inputMode="decimal" defaultValue={video ? String(video.pricePaise / 100) : ""} hint="Changes apply to new orders only." required />
      </div>
      <Field
        name="thumbnail" label={video?.hasThumbnail ? "Replace thumbnail" : "Thumbnail"} type="file"
        accept="image/jpeg,image/png,image/webp" hint="JPEG, PNG or WebP, 16:9, up to 2 MB."
        maxBytes={MAX_THUMBNAIL_BYTES}
      />
      <div>
        <Checkbox name="previewEnabled" label="Offer a free preview (upload a separate preview clip)" defaultChecked={video?.previewEnabled} />
      </div>
      <SubmitButton pendingLabel="Saving…">{video ? "Save changes" : "Create and continue to upload"}</SubmitButton>
    </ActionForm>
  );
}
