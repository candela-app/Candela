import React from 'react';

export function Skeleton({
  className = '',
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`animate-pulse bg-gray-200/80 rounded-xl ${className}`}
      {...props}
    />
  );
}

export function ModuleCardSkeleton() {
  return (
    <div className="relative overflow-hidden h-[175px] w-full rounded-[22px] bg-white shadow-sm border border-shell-border p-6 flex flex-col justify-between animate-pulse">
      <div className="absolute top-0 left-0 right-0 h-1.5 bg-shell-hover" />
      <div className="pt-1">
        <div className="h-6 w-36 bg-shell-hover rounded-lg mb-2.5" />
        <div className="h-3 w-48 bg-shell-hover rounded-md mb-1.5" />
        <div className="h-3 w-32 bg-shell-hover rounded-md" />
      </div>
      <div className="flex items-center justify-between pt-3">
        <div className="h-4 w-20 bg-shell-hover rounded-full" />
        <div className="h-4 w-14 bg-shell-hover rounded-md" />
      </div>
    </div>
  );
}

export function LevelCardSkeleton() {
  return (
    <div className="h-[160px] w-full rounded-[16px] bg-white shadow-md border-2 border-transparent p-6 flex flex-col justify-center items-center gap-3 animate-pulse">
      <div className="h-7 w-40 bg-shell-hover rounded-xl" />
      <div className="h-3 w-24 bg-shell-hover rounded-md" />
    </div>
  );
}

export function GeoboardCardSkeleton() {
  return (
    <div className="relative overflow-hidden min-h-[190px] w-full rounded-[22px] bg-white shadow-sm border border-shell-border p-6 flex flex-col justify-between animate-pulse">
      <div className="absolute top-0 left-0 right-0 h-1.5 bg-shell-hover" />
      <div className="pt-1">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-9 h-9 rounded-xl bg-shell-hover shrink-0" />
          <div className="h-6 w-36 bg-shell-hover rounded-lg" />
        </div>
        <div className="h-3.5 w-full bg-shell-hover rounded-md mb-2" />
        <div className="h-3 w-3/4 bg-shell-hover rounded-md" />
      </div>
      <div className="flex items-center justify-between mt-4">
        <div className="h-5 w-20 bg-shell-hover rounded-full" />
        <div className="h-4 w-16 bg-shell-hover rounded-md" />
      </div>
    </div>
  );
}

export function PatientDashboardSkeleton() {
  return (
    <div className="w-full flex-1 flex flex-col">
      {/* Header bar skeleton */}
      <div className="max-w-6xl mx-auto w-full px-8 pt-8 pb-2 flex items-center justify-between">
        <div>
          <div className="h-8 w-44 bg-shell-hover rounded-xl mb-2 animate-pulse" />
          <div className="h-4 w-60 bg-shell-hover rounded-md animate-pulse" />
        </div>
        <div className="h-10 w-28 bg-shell-hover rounded-xl animate-pulse" />
      </div>

      {/* Grid of family cards */}
      <main className="grid content-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5 px-8 py-6 max-w-6xl mx-auto w-full">
        <ModuleCardSkeleton />
        <ModuleCardSkeleton />
        <ModuleCardSkeleton />
        <ModuleCardSkeleton />
        <ModuleCardSkeleton />
      </main>
    </div>
  );
}

export function LevelSelectionSkeleton({ count = 4, isGeoboard = false }: { count?: number; isGeoboard?: boolean }) {
  return (
    <div className="w-full flex-1 flex flex-col">
      <div className="max-w-6xl mx-auto w-full px-8 pt-8 pb-2">
        <div className="h-8 w-48 bg-shell-hover rounded-xl mb-2 animate-pulse" />
        <div className="h-4 w-72 bg-shell-hover rounded-md animate-pulse" />
      </div>
      <main
        className={`grid content-start gap-x-6 gap-y-5 px-8 py-6 max-w-6xl mx-auto w-full ${
          isGeoboard
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {Array.from({ length: count }).map((_, idx) =>
          isGeoboard ? <GeoboardCardSkeleton key={idx} /> : <LevelCardSkeleton key={idx} />,
        )}
      </main>
    </div>
  );
}

export function DoctorDashboardSkeleton() {
  return (
    <div className="min-h-dvh bg-[#f5f0e1] font-poppins flex animate-pulse">
      <aside className="hidden lg:flex lg:ml-[13px] lg:my-[13px] lg:h-[calc(100dvh-26px)] lg:w-[72px] lg:shrink-0 lg:flex-col lg:items-center lg:gap-4 lg:rounded-[13px] lg:border lg:border-[#e4dcc6] lg:bg-white lg:px-[10px] lg:py-[13px]">
        <div className="size-9 rounded-[10px] bg-shell-hover" />
        <div className="h-12 w-12 rounded-[10px] bg-brand-soft" />
        <div className="space-y-2 pt-2">
          <div className="size-11 rounded-[10px] bg-brand-soft" />
          <div className="size-11 rounded-[10px] bg-shell-hover" />
          <div className="size-11 rounded-[10px] bg-shell-hover" />
          <div className="size-11 rounded-[10px] bg-shell-hover" />
        </div>
      </aside>
      <div className="flex-1 min-w-0">
        <div className="px-[13px] pt-[13px] pb-[8px]">
          <div className="mx-auto flex max-w-[1184px] items-center justify-end gap-2">
            <div className="size-9 sm:w-[230px] rounded-xl bg-white border border-[#e4dcc6]" />
            <div className="size-9 rounded-xl bg-white border border-[#e4dcc6]" />
          </div>
        </div>
        <main className="mx-auto max-w-[1184px] space-y-6 px-6 py-2">
          <div className="space-y-1.5">
            <div className="h-7 w-60 rounded-lg bg-slate-200/80" />
            <div className="h-4 w-72 rounded bg-shell-hover" />
          </div>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <div className="h-28 rounded-[13px] border border-[#e4dcc6] bg-white" />
            <div className="h-28 rounded-[13px] border border-[#e4dcc6] bg-white" />
            <div className="h-28 rounded-[13px] border border-[#e4dcc6] bg-white" />
            <div className="h-28 rounded-[13px] border border-[#e4dcc6] bg-white" />
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(270px,1fr)]">
            <div className="h-64 rounded-[13px] border border-[#e4dcc6] bg-white" />
            <div className="h-64 rounded-[13px] border border-[#e4dcc6] bg-white" />
          </div>
        </main>
      </div>
    </div>
  );
}
