"use client";

import {
  MotionAccordion,
  type MotionAccordionItem,
} from "@/components/unlumen-ui/motion-faqs-accordion";

const MANN_KI_BAAT_ITEMS: MotionAccordionItem[] = [
  {
    question: "what is mann ki baat?",
    answer:
      "a short note from us — why ejam exists, how tools get picked, and what we're thinking about next. no marketing fluff.",
  },
  {
    question: "can i submit a community tool?",
    answer:
      "yes. hit add a tool, tell us what it does, and we'll review before it shows up. not everything ships — that's the point.",
  },
  {
    question: "why open source?",
    answer:
      "so you can read the code, fork it, and trust the ranks aren't vibes. if something's wrong, you can see it and fix it.",
  },
];

export function MannKiBaat() {
  return (
    <MotionAccordion
      items={MANN_KI_BAAT_ITEMS}
      gap={10}
      className="mt-8 sm:mt-10"
    />
  );
}
