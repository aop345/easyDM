import { defineStore } from "pinia";
import { createId } from "../../model/factory";
import type { CommandRecord } from "../command";
import type { OperationLogEntry } from "../types";

/**
 * 操作日志条数上限，避免长时间使用无限增长。
 */
const MAX_LOG_ENTRIES = 500;

/**
 * 操作日志展示状态入口，不作为撤销数据源。
 */
export const useOperationLogStore = defineStore("operationLog", {
  state: () => ({
    entries: [] as OperationLogEntry[],
  }),
  getters: {
    count: (state) => state.entries.length,
  },
  actions: {
    append(entry: OperationLogEntry): void {
      this.entries.push(entry);
      if (this.entries.length > MAX_LOG_ENTRIES) {
        this.entries.splice(0, this.entries.length - MAX_LOG_ENTRIES);
      }
    },
    appendCommandRecord(record: CommandRecord): void {
      this.append({
        id: record.id,
        timestamp: record.timestamp,
        category: record.category,
        action: record.action,
        label: record.label,
        success: record.success,
        issueCount: record.issueCount,
      });
    },
    appendMessage(
      category: string,
      action: string,
      label: string,
      message: string,
      success = true,
    ): void {
      this.append({
        id: createId(),
        timestamp: new Date().toISOString(),
        category,
        action,
        label,
        success,
        issueCount: 0,
        message,
      });
    },
    clear(): void {
      this.entries = [];
    },
  },
});
