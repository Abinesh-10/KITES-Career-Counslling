import "server-only";
import { allRows } from "@/lib/all-rows";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type Slot = { id: string; serviceId: string; startsAt: string; endsAt: string; capacity: number; seatsLeft: number };
export type Service = {
  id: string;
  type: "individual" | "group";
  category: "counselling" | "assessment";
  title: string;
  description: string;
  pricePaise: number;
  durationMinutes: number;
  slots: Slot[];
};

type SlotRow = { id: string; service_id: string; starts_at: string; ends_at: string; capacity: number; seats_left: number };

export async function listServices(): Promise<{ services: Service[]; error: boolean }> {
  if (!isSupabaseConfigured) return { services: [], error: false };
  const supabase = await createClient();
  const [services, slots] = await Promise.all([
    supabase
      .from("counselling_services")
      .select("id, type, category, title, description, price_paise, duration_minutes")
      .eq("is_active", true)
      .order("created_at"),
    allRows<SlotRow>((from, to) => supabase.rpc("upcoming_slots").range(from, to)),
  ]);
  if (services.error || slots.error) {
    console.error("listServices failed", services.error?.message ?? slots.error?.message);
    return { services: [], error: true };
  }
  return {
    error: false,
    services: services.data.map((s) => ({
      id: s.id,
      type: s.type,
      category: s.category,
      title: s.title,
      description: s.description,
      pricePaise: s.price_paise,
      durationMinutes: s.duration_minutes,
      slots: slots.data
        .filter((slot) => slot.service_id === s.id)
        .map((slot) => ({
          id: slot.id,
          serviceId: slot.service_id,
          startsAt: slot.starts_at,
          endsAt: slot.ends_at,
          capacity: slot.capacity,
          seatsLeft: slot.seats_left,
        })),
    })),
  };
}
