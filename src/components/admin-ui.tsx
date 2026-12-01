import Link from "next/link";

export function AdminPage({ title, intro, actions, children }: { title: string; intro?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="container-page py-8 sm:py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line-strong pb-5">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
          {intro && <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{intro}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

export function Table({ head, empty, children, count }: { head: string[]; empty: string; count: number; children: React.ReactNode }) {
  if (!count) return <p className="panel px-4 py-6 text-sm text-muted">{empty}</p>;
  return (
    <div className="panel overflow-x-auto">
      <table className="data-table">
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Pager({ page, total, pageSize, href }: { page: number; total: number; pageSize: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm">
      {page > 1 ? <Link className="btn btn-outline btn-sm" href={href(page - 1)}>Previous</Link> : <span />}
      <span className="text-muted">Page {page} of {pages}</span>
      {page < pages ? <Link className="btn btn-outline btn-sm" href={href(page + 1)}>Next</Link> : <span />}
    </nav>
  );
}

export const pageNumber = (value: string | undefined) => Math.max(1, Math.min(10_000, Number.parseInt(value ?? "1", 10) || 1));
