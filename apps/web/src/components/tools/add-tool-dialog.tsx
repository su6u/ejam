"use client";

import Image from "next/image";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { homePillClass, pressableClass } from "@/lib/pressable";
import { cn } from "@/lib/utils";

/** dialog actions share one size and type; the ::after box enlarges the tap target */
const dialogActionClass = cn(
  "relative inline-flex h-9 min-w-[5rem] items-center justify-center rounded-full px-4",
  "font-instrument-sans text-[13px] font-medium leading-none tracking-tight",
  "after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']",
  "transition-[scale,box-shadow,background-color] duration-150 ease-out",
  pressableClass,
  "[@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.03]",
);

export function AddToolDialog() {
  return (
    <Dialog>
      <DialogTrigger className={cn(homePillClass, "shrink-0")}>
        <Image
          src="/icons/plus.svg"
          alt=""
          width={14}
          height={14}
          aria-hidden
          className="size-3 shrink-0"
        />
        add a tool
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="flex min-h-72 flex-col sm:min-h-80"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Add a tool</DialogTitle>

        <div className="mt-auto flex items-center justify-end gap-2.5 pt-4">
          <button
            type="button"
            className={cn(
              dialogActionClass,
              "bg-[#FDFDFD] text-[#2e2e2e] shadow-[0_0_0_1px_rgb(0_0_0_/0.08)]",
              "[@media(hover:hover)_and_(pointer:fine)]:hover:shadow-[0_2px_12px_rgb(0_0_0_/0.22)]",
            )}
          >
            add
          </button>
          <DialogClose
            className={cn(
              dialogActionClass,
              "bg-[#e87070] text-[#FDFDFD]",
              "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#f28a8a]",
            )}
          >
            close
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
