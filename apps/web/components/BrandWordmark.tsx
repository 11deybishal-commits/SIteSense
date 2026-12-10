export function BrandLogo({ size = "sm" }: { size?: "sm" | "md" }) {
  const imgCls = size === "md" ? "h-10 w-auto" : "h-8 w-auto";
  const textCls = size === "md" ? "text-xl" : "text-lg";
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="rounded-lg bg-black/90 px-1.5 py-1 border border-zinc-800/80 flex items-center justify-center shrink-0">
        <img
          src="/images/sitesense-logo.png"
          alt="SiteSense Logo"
          className={`${imgCls} object-contain mix-blend-lighten`}
        />
      </div>
      <span className={`${textCls} font-bold tracking-tight text-white leading-none`}>
        Site<span className="font-cursive font-bold text-amber-400 italic ml-0.5 pr-0.5">Sense</span>
      </span>
    </div>
  );
}

export function BrandHeroTitle({ size = "lg" }: { size?: "lg" | "md" }) {
  const isLg = size === "lg";
  return (
    <div className="select-none space-y-3">
      <div className="inline-flex items-center gap-4">
        <div className="rounded-xl bg-black/80 p-2 border border-white/10 shadow-2xl">
          <img
            src="/images/sitesense-logo.png"
            alt="SiteSense"
            className={`${isLg ? "h-14 sm:h-16" : "h-11"} w-auto object-contain mix-blend-lighten`}
          />
        </div>
        <h1
          className={`leading-none tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.7)] ${
            isLg ? "text-5xl sm:text-7xl md:text-8xl" : "text-4xl sm:text-5xl"
          }`}
        >
          <span className="font-extrabold tracking-tighter">Site</span>
          <span className="font-cursive font-bold text-amber-400 italic ml-1 pr-1">Sense</span>
        </h1>
      </div>
      <p
        className={`font-serif-editorial italic text-amber-100/95 tracking-wide drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)] ${
          isLg ? "text-xl sm:text-2xl" : "text-base sm:text-lg"
        }`}
      >
        Construction Progress, Risk &amp; Field Operations
      </p>
    </div>
  );
}
