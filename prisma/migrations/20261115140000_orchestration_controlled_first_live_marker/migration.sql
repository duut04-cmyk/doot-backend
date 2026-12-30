-- Stage 2D.2: queryable marker for controlled first-live orchestration selections.
ALTER TABLE "OrchestrationOption"
ADD COLUMN "controlledFirstLiveSelection" BOOLEAN NOT NULL DEFAULT false;