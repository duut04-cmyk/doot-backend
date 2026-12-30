import type { OrchestrationOptionDto } from "../../../orchestration/orchestration.types.js";
import { SHIPROCKET_CONTROLLED_FIRST_LIVE_SELECTION_REASON } from "./shiprocket-controlled-first-live.constants.js";

export type ControlledFirstLiveSelectableOption = Pick<
  OrchestrationOptionDto,
  "selectionReason" | "controlledFirstLiveSelection"
>;

export function isControlledFirstLiveOrchestrationOption(
  option: ControlledFirstLiveSelectableOption | null | undefined,
): boolean {
  if (!option) {
    return false;
  }
  if (option.controlledFirstLiveSelection === true) {
    return true;
  }
  return option.selectionReason === SHIPROCKET_CONTROLLED_FIRST_LIVE_SELECTION_REASON;
}
