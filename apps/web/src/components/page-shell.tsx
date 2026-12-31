// Per-page frame rendered inside the app shell (sidebar lives in the layout).
// Provides a sticky topbar with breadcrumb + title + optional actions, and a
// scrollable, padded content area. Pass `fullBleed` for screens that manage
// their own full-height layout (e.g. the inbox).
export function PageShell({
  title,
  crumb = "Sunaidi Expo",
  actions,
  fullBleed = false,
  children,
}: {
  title: string;
  crumb?: string;
  actions?: React.ReactNode;
  fullBleed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <header className="sticky top-0 z-10 flex items-center gap-4 border-b border-gray-200 bg-gray-50/80 px-6 py-3 backdrop-blur sm:px-8">
        <div>
          <div className="text-xs font-medium text-gray-500">{crumb}</div>
          <h2 className="text-lg text-gray-800">{title}</h2>
        </div>
        {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
      </header>
      {fullBleed ? (
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      ) : (
        <main className="animate-rise flex-1 overflow-auto p-6 sm:p-8">{children}</main>
      )}
    </>
  );
}
