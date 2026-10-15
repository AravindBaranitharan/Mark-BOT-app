"use client";

import { STEPS, type StepKey } from "./types";

export type StepState = "complete" | "active" | "available" | "locked";

interface Props {
  current: StepKey | null;
  /** A step is "complete" once its work is finished. */
  complete: Record<StepKey, boolean>;
  locked: Record<StepKey, boolean>;
  /** Short line under each label, e.g. the script status or the shoot date. */
  captions: Record<StepKey, string>;
  lockedReasons: Record<StepKey, string>;
  onSelect: (step: StepKey) => void;
}

export function FlowStepper({ current, complete, locked, captions, lockedReasons, onSelect }: Props) {
  return (
    <nav aria-label="Topic production steps">
      <div role="list" className="tf-nav">
        {STEPS.map((step, i) => {
          const state: StepState = locked[step.key]
            ? "locked"
            : complete[step.key]
              ? "complete"
              : current === step.key
                ? "active"
                : "available";
          const isCurrent = current === step.key;

          return (
            <div role="listitem" key={step.key} className="contents">
              <button
                type="button"
                className="tf-step"
                data-state={state}
                data-current={isCurrent}
                data-complete={complete[step.key]}
                data-last={i === STEPS.length - 1}
                // aria-disabled (not disabled) keeps locked steps focusable so their reason can be read
                aria-disabled={locked[step.key] || undefined}
                aria-current={isCurrent ? "step" : undefined}
                title={locked[step.key] ? lockedReasons[step.key] : undefined}
                onClick={() => {
                  if (!locked[step.key]) onSelect(step.key);
                }}
              >
                <span className="tf-node">
                  <span className="tf-node-num">{i + 1}</span>
                  <svg
                    className="tf-node-check"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
                <span className="tf-step-text">
                  <span className="tf-step-eyebrow">Step {i + 1}</span>
                  <span className="tf-step-label">{step.label}</span>
                  <span className="tf-step-caption">
                    {locked[step.key] ? "Locked" : captions[step.key]}
                  </span>
                </span>
                {complete[step.key] && <span className="sr-only">Completed</span>}
                {locked[step.key] && <span className="sr-only">{lockedReasons[step.key]}</span>}
              </button>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
