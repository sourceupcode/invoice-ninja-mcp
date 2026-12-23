import { z } from "zod";
import { createTool } from "../../helpers/create-tool.js";
import { apiGet } from "../../client/api-client.js";
import { describeTimeLog, formatDuration, formatStoredTimeLog, parseTimeLog, totalSeconds } from "../../helpers/task-time.js";


const GetTaskTool = createTool(
  "get-task",
  "Get a single task by ID from Invoice Ninja. Returns full details including time log, project, client and linked invoice. The time log is shown twice: human-readable, then verbatim as stored (unix-second epochs, full notes, billable flags, entry indices) for rebuilding or surgical edits.",
  {
    id: z.string().describe("The hashed task ID"),
  },
  async ({ id }) => {
    const response = await apiGet<{ data: Record<string, unknown> }>(`/tasks/${id}`, {
      include: "client,project,status,assigned_user",
    });

    if (response.isError) {
      return {
        content: [{ type: "text" as const, text: `Error getting task: ${response.error}` }],
        isError: true,
      };
    }

    const t = response.result.data;
    const client = t.client as Record<string, unknown> | undefined;
    const project = t.project as Record<string, unknown> | undefined;
    const status = t.status as Record<string, unknown> | undefined;
    const user = t.assigned_user as Record<string, unknown> | undefined;
    const who = user
      ? [user.first_name, user.last_name].filter(Boolean).join(" ") || String(user.email ?? "")
      : "";
    const duration = totalSeconds(t.time_log);
    const rate = Number(t.rate ?? 0);

    const body = [
      `ID: ${t.id}`,
      `Number: ${t.number || "(none)"}`,
      `Description: ${t.description || "(none)"}`,
      `Client: ${client?.display_name || t.client_id || "N/A"}`,
      `Project: ${project?.name || t.project_id || "N/A"}`,
      `Invoice: ${t.invoice_id || "(not invoiced)"}`,
      `Status: ${status ? status.name : t.status_id}`,
      `Assigned user: ${who || t.assigned_user_id || "N/A"}`,
      `Rate: ${rate || "N/A"}`,
      `Logged: ${formatDuration(duration)} (${duration}s)`,
      `Amount: ${rate ? ((duration / 3600) * rate).toFixed(2) : "N/A"}`,
      `Running: ${t.is_running ? "yes" : "no"}`,
      `Due: ${t.due_date || "N/A"}`,
      `Estimated: ${t.estimated_duration ? formatDuration(Number(t.estimated_duration)) : "N/A"}`,
      // The instance stores unix seconds; rendering them in UTC next to an
      // operator's local-time range is how a write was judged a collision when
      // it was not. Label it instead of leaving the reader to guess.
      `Time log (${parseTimeLog(t.time_log).length} entr(ies), times in UTC):\n  ${describeTimeLog(t.time_log)}`,
      // Rounded minutes hide seconds and drop epochs entirely, so any correction
      // of an existing entry would have to guess its boundaries. Show the stored
      // values too: index-addressable, byte-comparable, no reconstruction.
      `Time log stored values:\n  ${formatStoredTimeLog(t.time_log).split("\n").join("\n  ")}`,
    ].join("\n");

    return { content: [{ type: "text" as const, text: body }] };
  },
);

export default GetTaskTool;
