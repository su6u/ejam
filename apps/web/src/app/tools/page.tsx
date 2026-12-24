import Image from "next/image";
import Link from "next/link";
import {
  homeCardsRowClass,
  homePageContainerClass,
  homeTaglineColumnClass,
} from "@/components/app-layout";
import { GradientText } from "@/components/gradient-text";
import { HOME_TOOL_CARDS } from "@/components/home/home-tools-section";
import { AddToolDialog } from "@/components/tools/add-tool-dialog";
import { MannKiBaat } from "@/components/tools/mann-ki-baat";
import { DashedLine } from "@/components/ui/dashed-line";
import { ToolCardGrid, type ToolCardItem } from "@/components/ui/tools-card";
import { TOOL_REQUEST_ISSUE_URL } from "@/lib/github";
import {
  homeCardPillClass,
  homePillClass,
  pressableClass,
} from "@/lib/pressable";
import { cn } from "@/lib/utils";

const prideGradientColors = [
  "#E40303",
  "#FF8C00",
  "#FFED00",
  "#008026",
  "#24408E",
  "#732982",
] as const;

const EMPTY_TOOL_CARD: ToolCardItem = {
  cardClassName:
    "border-transparent bg-transparent shadow-[var(--shadow-border)]",
};

const COMMUNITY_PLACEHOLDER_CARDS: ToolCardItem[] = Array.from(
  { length: 5 },
  () => EMPTY_TOOL_CARD,
);

const TOOLS_PAGE_CARDS: ToolCardItem[] = [
  ...HOME_TOOL_CARDS.map((item) => ({
    ...item,
    cardClassName: cn(item.cardClassName, "tool-card-surface"),
  })),
  EMPTY_TOOL_CARD,
];

export default function ToolsPage() {
  return (
    <div className="tools-page min-h-svh bg-[#191919]">
      <Link
        href="/"
        className={cn(
          "fixed top-5 left-8 z-40 inline-flex min-h-10 items-center gap-2 sm:top-6 sm:left-12 md:top-7 md:left-16",
          "font-instrument-sans text-sm font-medium text-[#FDFDFD]/70",
          "transition-colors duration-150 ease-out",
          "[@media(hover:hover)_and_(pointer:fine)]:hover:text-[#FDFDFD]",
          pressableClass,
        )}
      >
        <Image
          src="/icons/back.svg"
          alt=""
          width={18}
          height={18}
          aria-hidden
          className="size-4 shrink-0"
        />
        back to home
      </Link>
      <header className="relative w-full shrink-0 pt-5 pb-2.5 sm:pt-6 sm:pb-3 md:pt-7 md:pb-4">
        <div className="flex w-full justify-center px-4 md:px-6">
          <Link
            href="/"
            aria-label="Ejam home"
            className={cn(
              "group relative flex min-h-10 min-w-10 shrink-0 items-center",
              pressableClass,
            )}
          >
            <Image
              src="/identity/logo.svg"
              alt=""
              width={116}
              height={92}
              priority
              aria-hidden
              className="h-5.5 outline outline-1 -outline-offset-1 outline-white/10 transition-[outline-color] duration-150 ease-out sm:h-6 md:h-7 [@media(hover:hover)_and_(pointer:fine)]:group-hover:outline-white/25"
              style={{ width: "auto" }}
            />
          </Link>
        </div>
      </header>

      <main className={cn(homePageContainerClass, "pb-16")}>
        <div className="flex w-full shrink-0 justify-center pt-9 sm:pt-12 md:pt-16">
          <p
            className={cn(
              homeTaglineColumnClass,
              "home-tagline font-instrument-sans text-balance text-[clamp(1.3125rem,3.8vw+0.65rem,1.875rem)] font-normal leading-[1.38] tracking-[-0.01em] text-[#FDFDFD] sm:leading-[1.35] md:leading-[1.32]",
            )}
          >
            <GradientText
              className="font-serif-display italic"
              colors={[...prideGradientColors]}
              animate={false}
            >
              Cumulative
            </GradientText>{" "}
            collection of tools for students, by students
          </p>
        </div>

        <div className="mt-20 flex items-center justify-between gap-4 sm:mt-24 md:mt-28">
          <h1 className="min-w-0 font-instrument-sans text-balance text-[clamp(1.125rem,2.5vw+0.55rem,1.375rem)] font-normal leading-[1.3] tracking-[-0.015em] text-[#FDFDFD]">
            ejam nerdy tools
            <span className="pl-4" aria-hidden>
              🤓☝️
            </span>
          </h1>
          <a
            href={TOOL_REQUEST_ISSUE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(homePillClass, "shrink-0")}
          >
            <Image
              src="/icons/plus.svg"
              alt=""
              width={14}
              height={14}
              aria-hidden
              className="size-3 shrink-0"
            />
            request a tool
          </a>
        </div>

        <div
          className={cn(
            homeCardsRowClass,
            "mx-0 mt-10 max-w-[45rem] sm:mt-12 sm:max-w-[48rem] md:mt-14",
          )}
        >
          <ToolCardGrid
            compact
            className="grid-cols-3 gap-2.5"
            items={TOOLS_PAGE_CARDS}
            renderPillLink={(href, children) => (
              <Link
                href={href}
                prefetch
                aria-label="Try College Predictor tool"
                className={homeCardPillClass}
              >
                {children}
              </Link>
            )}
          />
        </div>

        <DashedLine className="mt-12 sm:mt-14 md:mt-16" />

        <div className="mt-12 flex items-center justify-between gap-4 sm:mt-14 md:mt-16">
          <h2 className="min-w-0 font-instrument-sans text-balance text-[clamp(1.125rem,2.5vw+0.55rem,1.375rem)] font-normal leading-[1.3] tracking-[-0.015em] text-[#FDFDFD]">
            community tools
          </h2>
          <AddToolDialog />
        </div>

        <div
          className={cn(
            homeCardsRowClass,
            "mx-0 mt-10 max-w-[45rem] sm:mt-12 sm:max-w-[48rem]",
          )}
        >
          <ToolCardGrid
            compact
            className="grid-cols-3 gap-2.5"
            items={COMMUNITY_PLACEHOLDER_CARDS}
          />
        </div>

        <DashedLine className="mt-12 sm:mt-14 md:mt-16" />

        <h2 className="mt-12 min-w-0 font-instrument-sans text-balance text-[clamp(1.125rem,2.5vw+0.55rem,1.375rem)] font-normal leading-[1.3] tracking-[-0.015em] text-[#FDFDFD] sm:mt-14 md:mt-16">
          Mann Ki Baat
        </h2>

        <MannKiBaat />
      </main>
    </div>
  );
}
