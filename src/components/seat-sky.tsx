import { Patang } from "@/components/patang";

/** Seats drawn as kites: solid ones are still free, faded ones are taken. */
export function SeatSky({ capacity, seatsLeft }: { capacity: number; seatsLeft: number }) {
  if (capacity > 30) return null;
  return (
    <span aria-hidden className="mt-2 flex flex-wrap gap-1">
      {Array.from({ length: capacity }, (_, index) => (
        <Patang key={index} className={`h-6 w-5 ${index < capacity - seatsLeft ? "opacity-20 grayscale" : ""}`} />
      ))}
    </span>
  );
}
