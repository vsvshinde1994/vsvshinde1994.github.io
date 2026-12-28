import type { Metadata } from "next";
import { EventLoopGame } from "@/components/EventLoopGame";

export const metadata: Metadata = {
  title: "JS Event Loop Visualizer | Interview Prep",
  description:
    "Interactive JavaScript Event Loop visualizer and Predict & Play mini-game — Sync vs Microtasks (VIP) vs Macrotasks.",
};

export default function EventLoopPage() {
  return <EventLoopGame />;
}
