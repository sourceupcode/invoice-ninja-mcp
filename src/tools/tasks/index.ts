import ListTasksTool from "./list-tasks.tool.js";
import ListInvoiceTasksTool from "./list-invoice-tasks.tool.js";
import GetTaskTool from "./get-task.tool.js";
import ListTaskStatusesTool from "./list-task-statuses.tool.js";
import CreateTaskTool from "./create-task.tool.js";
import UpdateTaskTool from "./update-task.tool.js";
import UpdateTimeEntryTool from "./update-time-entry.tool.js";
import DeleteTaskTool from "./delete-task.tool.js";
import BulkTaskActionTool from "./bulk-task-action.tool.js";
import RegisterTimeEntriesTool from "./register-time-entries.tool.js";

export const TaskTools = [
  ListTasksTool,
  ListInvoiceTasksTool,
  GetTaskTool,
  ListTaskStatusesTool,
  CreateTaskTool,
  UpdateTaskTool,
  UpdateTimeEntryTool,
  DeleteTaskTool,
  BulkTaskActionTool,
  RegisterTimeEntriesTool,
];
