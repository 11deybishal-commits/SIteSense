import React from "react";

/**
 * Crisp geometric architectural monogram inspired by cantilevered beams & structural grids.
 * Renders cleanly on both pure white editorial headers and matte obsidian workspace rails.
 */
export function SiteSenseMark({
  className = "h-6 w-6",
  variant = "light",
}: {
  className?: string;
  variant?: "light" | "dark";
}) {
  const primary = variant === "dark" ? "#FFFFFF" : "#0B1B3A";
  const accent = "#2F53F4";

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Left structural column & rising diagonal */}
      <path d="M5 27V11L15 5V11L10.5 13.7V27H5Z" fill={primary} />
      {/* Right cantilevered tower */}
      <path d="M17.5 11.5L27 6V27H21.5V15.5L17.5 17.8V11.5Z" fill={primary} />
      {/* Blueprint cobalt datum square */}
      <rect x="13" y="21" width="6" height="6" fill={accent} />
    </svg>
  );
}

export function BrandLogo({
  size = "sm",
  variant = "dark",
}: {
  size?: "sm" | "md";
  variant?: "light" | "dark";
}) {
  const markCls = size === "md" ? "h-8 w-8" : "h-6 w-6";
  const textCls = size === "md" ? "text-[22px]" : "text-[18px]";
  const isDark = variant === "dark";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <SiteSenseMark className={`${markCls} shrink-0`} variant={variant} />
      <span
        className={`${textCls} leading-none tracking-[0.04em] uppercase flex items-baseline gap-[1px] ${
          isDark ? "text-white" : "text-navy"
        }`}
      >
        <span className="font-display font-bold tracking-[0.06em]">SITE</span>
        <span className="font-editorial font-normal italic tracking-[0.02em] text-[1.12em] normal-case pl-0.5">
          Sense
        </span>
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-cobalt ml-1 mb-[1px]" />
      </span>
    </div>
  );
}

export function BrandHeroTitle({
  size = "lg",
  variant = "dark",
}: {
  size?: "lg" | "md";
  variant?: "light" | "dark";
}) {
  const isLg = size === "lg";
  const isDark = variant === "dark";

  return (
    <div className="select-none space-y-3">
      <div className="inline-flex items-center gap-2.5">
        <span className="h-[1px] w-7 bg-cobalt" />
        <span
          className={`text-[10px] font-semibold uppercase tracking-[0.22em] ${
            isDark ? "text-zinc-300" : "text-navy-muted"
          }`}
        >
          Multimodal Construction Intelligence
        </span>
      </div>
      <h1
        className={`leading-[0.95] uppercase ${isDark ? "text-white" : "text-navy"} ${
          isLg ? "text-5xl sm:text-7xl xl:text-[82px]" : "text-4xl sm:text-5xl"
        }`}
      >
        <span className="block font-display font-bold tracking-[-0.01em]">
          EVIDENCE TO
        </span>
        <span className="block mt-1">
          <span className="font-editorial font-light tracking-[0.04em] mr-2.5 sm:mr-3.5 text-[1.03em]">
            STRUCTURAL
          </span>
          <span className="font-display font-bold tracking-[-0.01em] text-cobalt">
            CLARITY
          </span>
        </span>
      </h1>
    </div>
  );
}
