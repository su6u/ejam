"use client";

import { motion } from "motion/react";
import * as React from "react";
import { cn } from "@/lib/utils";

export interface MotionAccordionItem {
  question: React.ReactNode;
  answer: React.ReactNode;
}

export interface MotionAccordionProps {
  items: MotionAccordionItem[];
  /** @default 10 */
  gap?: number;
  className?: string;
}

/** Critically damped — no bounce (Apple UI default). */
const settleSpring = {
  type: "spring" as const,
  duration: 0.35,
  bounce: 0,
};

function AccordionItem({
  item,
  isOpen,
  onToggle,
  itemId,
  panelId,
}: {
  item: MotionAccordionItem;
  isOpen: boolean;
  onToggle: () => void;
  itemId: string;
  panelId: string;
}) {
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [contentH, setContentH] = React.useState(0);

  React.useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setContentH(el.scrollHeight));
    ro.observe(el);
    setContentH(el.scrollHeight);
    return () => ro.disconnect();
  }, []);

  return (
    <motion.div
      layout
      className={cn(
        "overflow-hidden rounded-xl border border-[#171717] bg-[#171717] text-[#FDFDFD]",
      )}
      transition={settleSpring}
      animate={{ scale: isOpen ? 1 : 0.99 }}
      initial={false}
      style={{ originX: 0.5, originY: 0 }}
    >
      <button
        id={itemId}
        type="button"
        aria-controls={panelId}
        aria-expanded={isOpen}
        onClick={onToggle}
        className={cn(
          "flex w-full cursor-pointer select-none items-center justify-between gap-3 px-4 py-3.5 text-left sm:px-5 sm:py-4",
          "transition-colors duration-150 ease-out",
          "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.03]",
        )}
      >
        <span className="font-instrument-sans text-[0.9375rem] font-medium leading-snug tracking-tight sm:text-base">
          {item.question}
        </span>

        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{
            rotate: isOpen ? 180 : 0,
            scale: isOpen ? 1 : 1,
          }}
          transition={settleSpring}
          className="inline-flex size-9 shrink-0 items-center justify-center text-[#FDFDFD]/70"
        >
          {isOpen ? (
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 2"
              fill="none"
              aria-hidden
            >
              <title>Collapse</title>
              <path
                d="M1 1h12"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              aria-hidden
            >
              <title>Expand</title>
              <path
                d="M7 1v12M1 7h12"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          )}
        </motion.span>
      </button>

      <motion.div
        id={panelId}
        role="region"
        aria-labelledby={itemId}
        animate={{
          height: isOpen ? contentH : 0,
          opacity: isOpen ? 1 : 0,
        }}
        initial={false}
        transition={{
          height: settleSpring,
          opacity: { duration: 0.18, ease: [0.2, 0, 0, 1] },
        }}
        style={{ overflow: "hidden" }}
      >
        <motion.div
          ref={contentRef}
          animate={{ y: isOpen ? 0 : -6 }}
          transition={settleSpring}
          className="px-4 pb-4 sm:px-5 sm:pb-5"
        >
          <p className="font-instrument-sans text-pretty text-sm leading-relaxed tracking-normal text-white/55 sm:text-[0.9375rem] sm:leading-relaxed">
            {item.answer}
          </p>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

export function MotionAccordion({
  items,
  gap = 10,
  className,
}: MotionAccordionProps) {
  const rawId = React.useId();
  const baseId = `accordion-${rawId.replace(/:/g, "")}`;

  const [openIndex, setOpenIndex] = React.useState<number | null>(null);

  const toggle = (i: number) => setOpenIndex((prev) => (prev === i ? null : i));

  return (
    <div className={cn("w-full", className)}>
      <div className="flex flex-col" style={{ gap }}>
        {items.map((item, i) => (
          <AccordionItem
            // biome-ignore lint/suspicious/noArrayIndexKey: FAQ order is static; question may be ReactNode
            key={i}
            item={item}
            isOpen={openIndex === i}
            onToggle={() => toggle(i)}
            itemId={`${baseId}-trigger-${i}`}
            panelId={`${baseId}-panel-${i}`}
          />
        ))}
      </div>
    </div>
  );
}
