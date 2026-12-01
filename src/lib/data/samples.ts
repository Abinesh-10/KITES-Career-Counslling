import type { VideoSummary } from "@/lib/data/catalog";

/**
 * Sample listings that show how the catalogue will look. They appear ONLY while
 * no database is connected, are labelled "Sample", have no video file and
 * cannot be bought or played. Real videos replace them automatically.
 */
const pcm = { slug: "pcm", code: "PCM", name: "Physics, Chemistry, Mathematics" };
const pcb = { slug: "pcb", code: "PCB", name: "Physics, Chemistry, Biology" };
const design = { slug: "designing", code: "Design", name: "Designing" };

const sample = (
  slug: string, category: VideoSummary["category"], title: string, rupees: number, minutes: number, description: string,
): VideoSummary => ({
  id: `sample-${slug}`, slug: `sample-${slug}`, title, description, pricePaise: rupees * 100,
  durationSeconds: minutes * 60, thumbnailUrl: null, previewEnabled: false, isPublished: true, isSample: true, category,
});

export const SAMPLE_VIDEOS: VideoSummary[] = [
  sample("pcm-beyond-engineering", pcm, "PCM: Beyond engineering", 199, 24,
    "A look at routes open to PCM students besides engineering, including sciences, mathematics and interdisciplinary study."),
  sample("pcm-planning-after-12", pcm, "PCM: Planning your options after Class 12", 249, 28,
    "How to line up courses, entrance routes and backup choices as a PCM student."),
  sample("pcb-beyond-mbbs", pcb, "PCB: Beyond MBBS", 199, 26,
    "Healthcare, life sciences, biotechnology and research routes for PCB students."),
  sample("pcb-planning-after-12", pcb, "PCB: Planning your options after Class 12", 249, 27,
    "How to line up courses, entrance routes and backup choices as a PCB student."),
  sample("design-which-field", design, "Designing: Which design field suits you?", 150, 18,
    "An introduction to different design disciplines and the kind of work each involves."),
  sample("design-portfolio", design, "Designing: Preparing a portfolio", 199, 22,
    "What a portfolio is for, and how to start building one."),
];
