import { ViewTransition } from "react";

/** The admin pages glide into each other the same way the public pages do (see globals.css, "page-in" and "page-out"). */
export default function AdminTemplate({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
