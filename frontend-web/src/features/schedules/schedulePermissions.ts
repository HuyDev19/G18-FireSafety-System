import type { Schedule } from "./schedules.types";

export type ScheduleAction = "reschedule" | "cancel" | "start";
export interface ScheduleActor {
  id: string;
  role: string;
}
const active = new Set(["PLANNED", "IN_PROGRESS", "OVERDUE"]);

// Navigation and status mutation are separate permissions. Backend remains authoritative.
export function canUpdateSchedule(
  schedule: Schedule,
  action: ScheduleAction,
  actor: ScheduleActor | null,
): boolean {
  if (!actor || !active.has(schedule.status)) return false;
  if (actor.role === "ADMIN" || actor.role === "LEADER") {
    return (
      action === "reschedule" ||
      action === "cancel" ||
      // Leader confirmation: LEADER plans/reviews inspections, never starts execution.
      (actor.role === "ADMIN" &&
        action === "start" &&
        (schedule.status === "PLANNED" || schedule.status === "OVERDUE"))
    );
  }
  return (
    actor.role === "INSPECTOR" &&
    actor.id === schedule.inspectorId &&
    action === "start" &&
    schedule.status === "PLANNED"
  );
}

export function scheduleInspectionAccess(
  schedule: Schedule,
  actor: ScheduleActor | null,
) {
  if (!actor) return null;
  if (
    (actor.role === "ADMIN" ||
      (actor.role === "INSPECTOR" && actor.id === schedule.inspectorId)) &&
    active.has(schedule.status)
  ) {
    return {
      label: "Thực hiện kiểm tra",
      enabled: true,
      explanation:
        actor.role === "INSPECTOR" && schedule.status === "OVERDUE"
          ? "Mở biểu mẫu kiểm tra; thao tác bắt đầu lịch quá hạn chưa khả dụng."
          : "",
    };
  }
  if (
    (actor.role === "LEADER" &&
      ["IN_PROGRESS", "COMPLETED"].includes(schedule.status)) ||
    (actor.role === "ADMIN" && schedule.status === "COMPLETED")
  ) {
    return { label: "Xem biên bản", enabled: true, explanation: "" };
  }
  return null;
}
