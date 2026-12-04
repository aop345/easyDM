<template>
  <div class="ai-panel">
    <!-- 未配置服务或正在调用时禁止发起新请求 -->
    <div class="section-title">{{ t("ai.serviceStatus") }}</div>
    <div class="status-row">
      <span :class="serviceStatus.ok ? 'success-note' : 'warning-text'">{{
        serviceStatus.text
      }}</span>
      <el-button link size="small" @click="openSettings">{{
        t("ai.config")
      }}</el-button>
    </div>
    <div class="notice">{{ t("ai.notice") }}</div>

    <!-- 写模式产出 operations 走 Diff；只读模式只产出 answer -->
    <div class="section-title">{{ t("ai.mode") }}</div>
    <el-radio-group v-model="mode" class="scope-group">
      <el-radio value="propose">{{ t("ai.generate") }}</el-radio>
      <el-radio value="answer">{{ t("ai.ask") }}</el-radio>
      <el-radio value="review">{{ t("ai.review") }}</el-radio>
      <el-radio value="explain">{{ t("ai.explain") }}</el-radio>
    </el-radio-group>

    <div class="section-title">{{ t("ai.contextScope") }}</div>
    <el-radio-group v-model="scope" class="scope-group">
      <el-radio value="currentTable">{{ t("ai.scopeCurrentTable") }}</el-radio>
      <el-radio value="currentDiagram">{{
        t("ai.scopeCurrentDiagram")
      }}</el-radio>
    </el-radio-group>
    <div class="text-secondary scope-note">{{ t("ai.contextNote") }}</div>

    <!-- 流式分片单独占一行，结束后并入历史 -->
    <div class="section-title">{{ t("ai.history") }}</div>
    <div class="history-list">
      <div
        v-for="(message, index) in messages"
        :key="index"
        class="history-item"
        :class="message.role"
      >
        <span class="role">{{
          message.role === "user" ? t("ai.roleMe") : t("ai.roleAi")
        }}</span>
        <span>{{ message.content }}</span>
      </div>
      <div v-if="busy && streamText" class="history-item assistant">
        <span class="role">{{ t("ai.roleAi") }}</span>
        <span class="stream-text">{{ streamText }}</span>
      </div>
      <div
        v-if="messages.length === 0 && !(busy && streamText)"
        class="text-secondary"
      >
        {{ t("ai.historyEmpty") }}
      </div>
    </div>

    <div class="section-title">{{ t("ai.input") }}</div>
    <el-input
      v-model="input"
      type="textarea"
      :rows="3"
      :placeholder="t('ai.inputPlaceholder')"
      :disabled="busy"
    />
    <div class="inline-actions input-actions">
      <el-button v-if="busy" type="danger" plain @click="stopGeneration">{{
        t("ai.stop")
      }}</el-button>
      <el-button
        v-else
        type="primary"
        :disabled="!input.trim() || !serviceStatus.ok"
        @click="generate"
        >{{ actionLabel }}</el-button
      >
      <el-button :disabled="busy || !input.trim()" @click="clearConversation">{{
        t("ai.clearConversation")
      }}</el-button>
    </div>

    <!-- 步骤条只反映状态，不驱动请求流程 -->
    <div class="section-title">{{ t("ai.flow") }}</div>
    <div class="step-flow">
      <span
        v-for="(step, index) in flowSteps"
        :key="step"
        class="flow-step"
        :class="{ done: index < flowProgress, active: index === flowProgress }"
        >{{ step }}</span
      >
    </div>

    <!-- 解析或校验失败只展示问题，不进入 Diff -->
    <template v-if="issues.length > 0">
      <div class="section-title">{{ t("ai.issues") }}</div>
      <div
        v-for="issue in issues"
        :key="`${issue.code}-${issue.message}`"
        class="issue-row"
      >
        <span :class="issue.level === 'error' ? 'error-text' : 'warning-text'"
          >{{ issue.code }} · {{ issue.message }}</span
        >
      </div>
    </template>

    <!-- 用户确认前提案不写入 PDM -->
    <template v-if="proposal">
      <div v-if="proposal.mode === 'propose'" class="section-title">
        {{ t("ai.result", { summary: proposal.summary }) }}
      </div>
      <div v-else class="section-title">
        {{ t("ai.answer", { summary: proposal.summary }) }}
      </div>
      <div v-if="proposal.mode === 'propose'" class="diff-list">
        <div
          v-for="(change, index) in diffRows"
          :key="index"
          class="diff-row"
          :class="{ risky: change.risky }"
        >
          <span class="diff-kind">{{ change.kind }}</span>
          <span>{{ change.detail }}</span>
          <span v-if="change.risky" class="risk-label">{{
            t("ai.diffRisky")
          }}</span>
        </div>
        <div v-if="hasLayoutOperations" class="notice">
          {{ t("ai.layoutNoStructureChange") }}
        </div>
      </div>
      <div v-else class="notice answer-text">{{ proposal.answer }}</div>
      <div
        v-if="proposal.mode === 'propose'"
        class="inline-actions diff-actions"
      >
        <el-button type="primary" :loading="applying" @click="apply">{{
          t("ai.applyConfirm")
        }}</el-button>
        <el-button :disabled="applying" @click="cancel">{{
          t("ai.cancelDiscard")
        }}</el-button>
      </div>
      <div v-if="proposal.mode === 'propose'" class="notice">
        {{ t("ai.applyNotice") }}
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { createId } from "../../model/factory";
import { createAiApplyCommand } from "../../app/command";
import { getCredential } from "../../app/services/credential-store";
import {
  requestAiProposal,
  AI_STOPPED_MESSAGE,
} from "../../app/services/ai-service";
import type { AiGenerationSignal } from "../../app/services/ai-service";
import { useI18n } from "../../app/i18n";
import type {
  AiContextScope,
  AiIssue,
  AiOperation,
  AiProposal,
  AiResponseMode,
} from "../../app/ai/types";
import type { TranslationKey } from "../../app/i18n";
import { useAiOperationLogStore } from "../../app/stores/aiOperationLog";
import { useDiagramStore } from "../../app/stores/diagram";
import { useLayoutStore } from "../../app/stores/layout";
import { useOperationLogStore } from "../../app/stores/operationLog";
import { useProjectStore } from "../../app/stores/project";
import { useSelectionStore } from "../../app/stores/selection";
import { useSettingsStore } from "../../app/stores/settings";

const { t } = useI18n();
const project = useProjectStore();
const diagramStore = useDiagramStore();
const selection = useSelectionStore();
const settings = useSettingsStore();
const layout = useLayoutStore();
const operationLog = useOperationLogStore();
const aiLog = useAiOperationLogStore();

/** 兼容旧设置中已移除的上下文范围，非法值回落到整图。 */
function normalizeScope(value: string): AiContextScope {
  return value === "currentTable" || value === "currentDiagram"
    ? value
    : "currentDiagram";
}

const mode = ref<AiResponseMode>("propose");
const scope = ref<AiContextScope>(normalizeScope(settings.llmContextScope));
// 设置页改动后同步，避免面板实例复用时沿用旧值
watch(
  () => settings.llmContextScope,
  (value) => {
    scope.value = normalizeScope(value);
  },
);
const input = ref("");
const messages = ref<Array<{ role: "user" | "assistant"; content: string }>>(
  [],
);
/** 待用户确认的提案；确认前不写入 PDM。 */
const proposal = ref<AiProposal | null>(null);
const issues = ref<AiIssue[]>([]);
const busy = ref(false);
const applying = ref(false);
/** 已到达的分片；请求结束或取消后清空。 */
const streamText = ref("");
/** 取消句柄同时作为分片丢弃标记，防止回调晚于本地取消到达。 */
const generationSignal = ref<AiGenerationSignal | null>(null);

const actionLabel = computed(() =>
  t(
    mode.value === "answer"
      ? "ai.ask"
      : mode.value === "review"
        ? "ai.review"
        : mode.value === "explain"
          ? "ai.explain"
          : "ai.generate",
  ),
);

/** 写模式多出校验、Diff、确认与应用步骤。 */
const flowSteps = computed(() =>
  mode.value === "propose"
    ? [
        t("ai.flowInput"),
        t("ai.flowScope"),
        t("ai.flowCall"),
        t("ai.flowParse"),
        t("ai.flowValidate"),
        t("ai.flowDiff"),
        t("ai.flowConfirm"),
        t("ai.flowApply"),
        t("ai.flowCanvas"),
        t("ai.flowUndo"),
      ]
    : [
        t("ai.flowInput"),
        t("ai.flowScope"),
        t("ai.flowCall"),
        t("ai.flowParse"),
        t("ai.flowAnswer"),
      ],
);

/** 返回当前步骤在 flowSteps 中的下标；下标是手写映射，改步骤顺序时需同步。 */
const flowProgress = computed(() => {
  // 6 用户确认 / 5 展示回答 / 4 本地校验 / 2 调用模型 / 1 输入需求
  if (proposal.value) {
    return proposal.value.mode === "propose" ? 6 : 5;
  }
  if (issues.value.length > 0) {
    return 4;
  }
  if (busy.value) {
    return 2;
  }
  if (input.value.trim()) {
    return 1;
  }
  return 0;
});

/** 服务状态决定生成按钮是否可用，调用中一律视为不可用。 */
const serviceStatus = computed(() => {
  if (busy.value || applying.value) {
    return { ok: false, text: t("ai.statusBusy") };
  }
  if (!settings.llmEndpoint || !settings.llmModel) {
    return { ok: false, text: t("ai.statusNoEndpoint") };
  }
  if (!settings.llmApiKeyRef) {
    return { ok: false, text: t("ai.statusNoKey") };
  }
  return { ok: true, text: t("ai.statusReady", { model: settings.llmModel }) };
});

// AiOperation 新增 kind 时必须补齐映射，否则 Diff 文案缺失
const operationLabels: Record<AiOperation["kind"], TranslationKey> = {
  addTable: "ai.op.addTable",
  addExistingTable: "ai.op.addExistingTable",
  updateTable: "ai.op.updateTable",
  deleteTable: "ai.op.deleteTable",
  addColumn: "ai.op.addColumn",
  updateColumn: "ai.op.updateColumn",
  deleteColumn: "ai.op.deleteColumn",
  addForeignKey: "ai.op.addForeignKey",
  deleteForeignKey: "ai.op.deleteForeignKey",
  addIndex: "ai.op.addIndex",
  setPrimaryKey: "ai.op.setPrimaryKey",
  deletePrimaryKey: "ai.op.deletePrimaryKey",
  addUniqueConstraint: "ai.op.addUniqueConstraint",
  updateUniqueConstraint: "ai.op.updateUniqueConstraint",
  deleteUniqueConstraint: "ai.op.deleteUniqueConstraint",
  updateIndex: "ai.op.updateIndex",
  deleteIndex: "ai.op.deleteIndex",
  updateForeignKey: "ai.op.updateForeignKey",
  autoLayout: "ai.op.autoLayout",
  alignNodes: "ai.op.alignNodes",
  distributeNodes: "ai.op.distributeNodes",
};

const layoutKinds = new Set<AiOperation["kind"]>([
  "addExistingTable",
  "autoLayout",
  "alignNodes",
  "distributeNodes",
]);

/** 布局类操作只改画布位置，需单独提示不改变数据库结构。 */
const hasLayoutOperations = computed(
  () =>
    proposal.value?.operations.some((operation) =>
      layoutKinds.has(operation.kind),
    ) ?? false,
);

/** 删除类操作标记为高风险，Diff 中高亮提醒。 */
const diffRows = computed(
  () =>
    proposal.value?.operations.map((operation) => ({
      kind: t(operationLabels[operation.kind]),
      detail: operationDetail(operation),
      risky:
        operation.kind === "deleteTable" ||
        operation.kind === "deleteColumn" ||
        operation.kind === "deleteForeignKey" ||
        operation.kind === "deletePrimaryKey" ||
        operation.kind === "deleteUniqueConstraint" ||
        operation.kind === "deleteIndex",
    })) ?? [],
);

/** 同批新增对象尚未写入 PDM，查不到名称时回退显示 ID 前缀。 */
function tableName(tableId: string): string {
  return (
    project.model?.tables.find((table) => table.id === tableId)?.name ??
    tableId.slice(0, 8)
  );
}

/** 同上：同批新增字段在应用前只能用 ID 指代。 */
function columnName(columnId: string): string {
  return (
    project.model?.columns.find((column) => column.id === columnId)?.name ??
    columnId.slice(0, 8)
  );
}

/** 把 ID 列表解析为可读名称，避免 Diff 只显示 Oid。 */
function idListLabel(ids: string[], resolve: (id: string) => string): string {
  return ids.map(resolve).join("、");
}

/** 按操作类型生成 Diff 描述；布局操作只显示作用对象。 */
function operationDetail(operation: AiOperation): string {
  if (operation.kind === "addTable") {
    return `${operation.name}（${operation.columns?.length ?? 0} columns）`;
  }
  if (operation.kind === "addExistingTable") {
    return tableName(operation.tableId);
  }
  if (operation.kind === "updateTable") {
    return `${tableName(operation.tableId)}：${
      Object.keys(operation)
        .filter((key) => !["kind", "tableId"].includes(key))
        .join("、") || "—"
    }`;
  }
  if (operation.kind === "deleteTable") {
    return tableName(operation.tableId);
  }
  if (operation.kind === "addColumn") {
    return `${tableName(operation.tableId)}.${operation.name}`;
  }
  if (operation.kind === "updateColumn") {
    return `${tableName(operation.tableId)}.${columnName(operation.columnId)}`;
  }
  if (operation.kind === "deleteColumn") {
    return `${tableName(operation.tableId)}.${columnName(operation.columnId)}`;
  }
  if (
    operation.kind === "addForeignKey" ||
    operation.kind === "updateForeignKey"
  ) {
    if (operation.kind === "addForeignKey") {
      return `${operation.name}：${tableName(operation.sourceTableId)} → ${tableName(operation.targetTableId)}`;
    }
    return operation.foreignKeyId.slice(0, 8);
  }
  if (operation.kind === "deleteForeignKey") {
    return operation.foreignKeyId.slice(0, 8);
  }
  if (operation.kind === "addIndex") {
    return `${tableName(operation.tableId)}.${operation.name}`;
  }
  if (operation.kind === "setPrimaryKey") {
    return `${tableName(operation.tableId)}：${idListLabel(operation.columnIds, columnName)}`;
  }
  if (operation.kind === "deletePrimaryKey") {
    return operation.primaryKeyId.slice(0, 8);
  }
  if (operation.kind === "addUniqueConstraint") {
    return `${tableName(operation.tableId)}.${operation.name}`;
  }
  if (
    operation.kind === "updateUniqueConstraint" ||
    operation.kind === "deleteUniqueConstraint"
  ) {
    return operation.constraintId.slice(0, 8);
  }
  if (operation.kind === "updateIndex" || operation.kind === "deleteIndex") {
    return operation.indexId.slice(0, 8);
  }
  if (operation.kind === "autoLayout") {
    return (
      project.diagrams.find((diagram) => diagram.id === operation.diagramId)
        ?.name ?? operation.diagramId.slice(0, 8)
    );
  }
  return `${idListLabel(operation.tableIds, tableName)} · ${operation.kind === "alignNodes" ? operation.alignment : operation.axis}`;
}

/** 跳转到 LLM 设置分类。 */
function openSettings(): void {
  settings.openSettingsWindow("llm");
}

/** 清空会话并丢弃未确认提案，不产生撤销记录。 */
function clearConversation(): void {
  messages.value = [];
  input.value = "";
  proposal.value = null;
  issues.value = [];
  streamText.value = "";
  generationSignal.value = null;
}

/** 先置本地标记再调用 IPC 取消，防止残留分片入列。 */
function stopGeneration(): void {
  if (generationSignal.value) {
    generationSignal.value.cancelled = true;
    generationSignal.value.cancel?.();
  }
}

/** 发起 LLM 请求并解析提案；失败只展示问题，不修改项目。 */
async function generate(): Promise<void> {
  if (!project.model || !input.value.trim()) {
    return;
  }
  // API Key 只从凭据存储读取，项目文件不落明文
  const apiKey = settings.llmApiKeyRef
    ? ((await getCredential(settings.llmApiKeyRef)) ?? "")
    : "";
  const signal: AiGenerationSignal = { cancelled: false };
  generationSignal.value = signal;
  streamText.value = "";
  messages.value.push({ role: "user", content: input.value.trim() });
  busy.value = true;
  issues.value = [];
  proposal.value = null;
  // 分片先进入流区，结束后由完整回答接管历史
  const result = await requestAiProposal(
    input.value.trim(),
    scope.value,
    {
      model: project.model,
      diagrams: project.diagrams,
      activeDiagramId: diagramStore.activeDiagramId,
      selection: selection.selection,
    },
    settings.currentSettings(),
    apiKey,
    mode.value,
    (chunk) => {
      streamText.value += chunk.text;
    },
    signal,
  );
  busy.value = false;
  generationSignal.value = null;
  streamText.value = "";
  // 主动取消不再追加失败原因，避免与用户预期冲突
  if (result.message === AI_STOPPED_MESSAGE) {
    messages.value.push({ role: "assistant", content: result.message });
    return;
  }
  if (result.success && result.proposal) {
    proposal.value = result.proposal;
    messages.value.push({
      role: "assistant",
      content: result.proposal.answer ?? result.proposal.summary,
    });
    operationLog.appendMessage(
      "ai",
      "generate",
      t("ai.generate"),
      result.proposal.mode === "propose"
        ? t("ai.logGenerate", { count: result.proposal.operations.length })
        : result.proposal.summary,
    );
  } else {
    issues.value =
      result.issues.length > 0
        ? result.issues
        : [
            {
              level: "error",
              code: "AI_REQUEST_FAILED",
              message: result.message ?? t("ai.requestFailed"),
            },
          ];
    messages.value.push({
      role: "assistant",
      content: result.message ?? t("ai.failure"),
    });
    operationLog.appendMessage(
      "ai",
      "generate",
      t("ai.generate"),
      result.message ?? t("ai.logGenerateFailed"),
      false,
    );
  }
}

/** 用户确认后统一经 Command 写入，成功后可一次撤销。 */
function apply(): void {
  if (!proposal.value || proposal.value.mode !== "propose") {
    return;
  }
  applying.value = true;
  // 应用阶段仍会二次校验，失败时保留提案供重新确认
  const result = project.execute(
    createAiApplyCommand(
      createId(),
      proposal.value.operations,
      diagramStore.activeDiagramId,
    ),
  );
  applying.value = false;
  if (!result?.success) {
    issues.value = result?.issues.map((issue) => ({
      level: issue.level === "error" ? "error" : "warning",
      code: issue.code,
      message: issue.message,
      objectId: issue.objectId,
    })) ?? [
      { level: "error", code: "AI_APPLY_FAILED", message: t("ai.applyFailed") },
    ];
    ElMessage.warning(t("ai.messageApplyFailed"));
    return;
  }
  messages.value.push({ role: "assistant", content: t("ai.messageApplied") });
  operationLog.appendMessage(
    "ai",
    "apply",
    t("ai.applyConfirm"),
    t("ai.logApply", { count: proposal.value.operations.length }),
  );
  aiLog.append({
    phase: "apply",
    mode: proposal.value.mode,
    scope: scope.value,
    detail: t("ai.logApply", { count: proposal.value.operations.length }),
    success: true,
  });
  proposal.value = null;
  issues.value = [];
  ElMessage.success(t("ai.messageApplied"));
}

/** 丢弃提案，不执行任何 Command。 */
function cancel(): void {
  if (!proposal.value) {
    return;
  }
  operationLog.appendMessage(
    "ai",
    "cancel",
    t("ai.cancelDiscard"),
    t("ai.logCancel", { count: proposal.value.operations.length }),
  );
  aiLog.append({
    phase: "cancel",
    mode: proposal.value.mode,
    scope: scope.value,
    detail: t("ai.logCancel", { count: proposal.value.operations.length }),
    success: true,
  });
  proposal.value = null;
  issues.value = [];
  ElMessage.info(t("ai.messageCancelled"));
}
</script>

<style scoped>
/* 通用排版与配色继承自 inspector.css，这里只保留 AI 面板专有规则 */
@import "./inspector.css";
.ai-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.status-row,
.inline-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.scope-group {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.scope-note {
  font-size: 11px;
}
.history-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  max-height: 160px;
  overflow: auto;
  padding: var(--space-2);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  font-size: 12px;
}
.history-item {
  display: flex;
  gap: var(--space-2);
}
.stream-text {
  min-width: 0;
  white-space: pre-wrap;
  word-break: break-all;
}
.role {
  color: var(--primary-color);
  font-weight: 600;
  flex: 0 0 auto;
}
.input-actions {
  justify-content: flex-end;
}
.step-flow {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.flow-step {
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  background: var(--app-bg);
  color: var(--text-secondary);
  font-size: 11px;
}
.flow-step.done {
  color: var(--success-color);
}
.flow-step.active {
  background: rgba(52, 120, 246, 0.12);
  color: var(--primary-color);
}
.diff-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  max-height: 180px;
  overflow: auto;
}
.diff-row {
  display: grid;
  grid-template-columns: 80px 1fr auto;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--app-bg);
  font-size: 12px;
}
.diff-row.risky {
  background: rgba(217, 72, 72, 0.1);
  border-left: 3px solid var(--error-color);
}
.diff-kind {
  font-weight: 600;
}
.risk-label {
  color: var(--error-color);
  font-weight: 600;
}
.diff-actions {
  justify-content: flex-end;
}
.issue-row {
  font-size: 12px;
}
.answer-text {
  white-space: pre-wrap;
}
</style>
