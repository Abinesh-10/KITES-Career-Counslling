import { ImageResponse } from "next/og";
import { brand } from "@/lib/brand";

export const alt = `${brand.fullName}: ${brand.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 90, background: "#0e4a4d", color: "#fbf8ef" }}>
        <div style={{ display: "flex", fontSize: 130, fontWeight: 800, letterSpacing: 10 }}>{brand.name}</div>
        <div style={{ display: "flex", fontSize: 44, letterSpacing: 0 }}>{brand.descriptor}</div>
        <div style={{ display: "flex", width: 160, height: 10, background: "#2cc4ba", margin: "48px 0" }} />
        <div style={{ display: "flex", fontSize: 46 }}>{brand.tagline}</div>
      </div>
    ),
    size,
  );
}
