import { buildingModeSignIn } from "@/app/actions/dev-login";
import { getViewer } from "@/lib/auth";
import { isBuildingMode } from "@/lib/dev-login";

/** A floating sign-in shortcut that exists only on the local development server. */
export async function BuildingMode() {
  if (!(await isBuildingMode())) return null;
  const viewer = await getViewer();
  return (
    <aside aria-label="Building mode" className="fixed bottom-3 right-3 z-50">
      <details className="rounded-md border-2 border-dashed border-brand bg-gold text-brand-dark shadow-lg">
        <summary className="cursor-pointer px-3 py-2 text-sm font-bold">
          {/* all tabs share one sign-in, so say whose it is */}
          Building mode: {viewer ? viewer.role : "signed out"}
        </summary>
        <form action={buildingModeSignIn} className="flex flex-col gap-2 px-3 pb-3">
          <button name="role" value="admin" className="btn btn-primary btn-sm">Enter as admin</button>
          <button name="role" value="student" className="btn btn-primary btn-sm">Enter as student</button>
        </form>
      </details>
    </aside>
  );
}
