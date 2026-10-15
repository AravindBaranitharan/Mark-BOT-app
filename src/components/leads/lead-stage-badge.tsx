import { Badge } from "@/components/ui/badge";
import { leadStageLabel } from "@/lib/leads/constants";

const STAGE_CLASSES: Record<string, string> = {
  new: "border-transparent bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  in_discussion:
    "border-transparent bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  proposal_sent:
    "border-transparent bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200",
  won: "border-transparent bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
  lost: "border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
};

export function LeadStageBadge({ stage }: { stage: string }) {
  return (
    <Badge variant="outline" className={STAGE_CLASSES[stage] ?? ""}>
      {leadStageLabel(stage)}
    </Badge>
  );
}
