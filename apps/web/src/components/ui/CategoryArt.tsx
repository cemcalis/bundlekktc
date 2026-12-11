// biome-ignore-all lint/suspicious/noArrayIndexKey: static, never-reordered lists (skeletons, decorative art, key points)
import type { CategorySlug } from "@ada/shared";
import { CATEGORY_ICONS, categoryGradient } from "@/lib/categories";
import { cn } from "@/lib/cn";

/** Pattern per category (DESIGN §8): ripples, stripes, price line, diagonals, circuit, waves, dots, meridians. */
function Pattern({ slug }: { slug: CategorySlug }) {
  const p = { fill: "none", stroke: "white", strokeWidth: 1.5, opacity: 0.2 } as const;
  switch (slug) {
    case "gundem":
      return (
        <g {...p}>
          {[30, 60, 90, 120, 150, 180].map((r) => (
            <circle key={r} cx="320" cy="40" r={r} />
          ))}
        </g>
      );
    case "siyaset":
      return (
        <g {...p}>
          {Array.from({ length: 14 }, (_, i) => (
            <line key={i} x1={i * 32} y1="0" x2={i * 32} y2="250" />
          ))}
        </g>
      );
    case "ekonomi":
      return (
        <polyline {...p} strokeWidth={3} points="0,200 50,170 100,185 160,120 220,140 280,70 340,90 400,30" />
      );
    case "spor":
      return (
        <g {...p}>
          {Array.from({ length: 10 }, (_, i) => (
            <line key={i} x1={i * 50 - 100} y1="250" x2={i * 50 + 100} y2="0" />
          ))}
        </g>
      );
    case "teknoloji":
      return (
        <g {...p}>
          <path d="M0 60H80V120H160V40H240V150H320V90H400" />
          <path d="M0 180H60V210H180V170H260V220H400" />
          <circle cx="80" cy="60" r="5" />
          <circle cx="240" cy="40" r="5" />
          <circle cx="320" cy="150" r="5" />
        </g>
      );
    case "yasam":
      return (
        <g {...p}>
          {[60, 110, 160, 210].map((y) => (
            <path key={y} d={`M0 ${y} C60 ${y - 30} 120 ${y + 30} 200 ${y} S340 ${y - 30} 400 ${y}`} />
          ))}
        </g>
      );
    case "magazin":
      return (
        <g fill="white" opacity={0.2}>
          {Array.from({ length: 8 }, (_, r) =>
            Array.from({ length: 14 }, (_, c) => (
              <circle key={`${r}-${c}`} cx={c * 30 + (r % 2) * 15} cy={r * 30 + 10} r="2.4" />
            )),
          )}
        </g>
      );
    case "dunya":
      return (
        <g {...p}>
          {[40, 90, 140, 190].map((rx) => (
            <ellipse key={rx} cx="300" cy="100" rx={rx} ry="160" />
          ))}
          <line x1="100" y1="100" x2="500" y2="100" />
        </g>
      );
  }
}

/**
 * Generative fallback for stories without an image: category gradient, pattern at 12-28% white and
 * the category icon at ~46% of the short side. Pure SVG + CSS gradient, identical in light/dark.
 */
export function CategoryArt({ category, className }: { category: CategorySlug; className?: string }) {
  const Icon = CATEGORY_ICONS[category];
  return (
    <div
      role="img"
      aria-hidden
      className={cn("relative size-full overflow-hidden", className)}
      style={{ backgroundImage: categoryGradient(category) }}
    >
      <svg
        viewBox="0 0 400 250"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 size-full"
        aria-hidden
      >
        <Pattern slug={category} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-white">
        <Icon className="h-[46%] w-auto opacity-90" strokeWidth={1.1} aria-hidden />
      </div>
    </div>
  );
}
