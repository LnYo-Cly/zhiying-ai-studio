import type { ReactNode } from "react";

export function AdminPageHeader({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-11 items-center justify-between gap-3">
      <div className="flex min-w-0 items-baseline gap-3">
        <h1 className="shrink-0 text-sm font-semibold text-foreground">{title}</h1>
        {description ? (
          <p className="hidden truncate text-xs text-muted-foreground lg:block">
            {description}
          </p>
        ) : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-1.5">{children}</div> : null}
    </div>
  );
}
