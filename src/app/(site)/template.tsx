import { ViewTransition } from "react";

/**
 * Every move between public pages glides: the old page eases out and the new one drifts in
 * gently from the left, like a breeze. The header and footer stay put. The styles are in globals.css
 * ("page-in" and "page-out") and are switched off for people who ask for reduced motion.
 * A template is rebuilt on each navigation, which is what lets the enter and exit run.
 */
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
