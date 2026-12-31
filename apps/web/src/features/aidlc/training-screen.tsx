"use client";
import dynamic from "next/dynamic";
import type { TrainingProps } from "./training/training-app";

/** The training, its example and its screens load on its own page only, and only in the browser: there is nothing to render before. */
const TrainingApp = dynamic(() => import("./training/training-app"), { ssr: false });
export function AidlcTrainingScreen(props: TrainingProps) {
  return <TrainingApp {...props} />;
}
