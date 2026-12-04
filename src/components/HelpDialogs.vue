<template>
  <el-dialog
    v-model="aboutVisible"
    :title="t('action.about')"
    width="440px"
    align-center
  >
    <dl class="about-list">
      <div v-for="row in aboutRows" :key="row.label" class="about-row">
        <dt>{{ row.label }}</dt>
        <dd>{{ row.value }}</dd>
      </div>
    </dl>
  </el-dialog>

  <el-dialog
    v-model="donateVisible"
    :title="t('donate.title')"
    width="1060px"
    class="donate-dialog"
    align-center
  >
    <p class="donate-message">{{ t("donate.message") }}</p>
    <img class="donate-image" :src="qrcodeUrl" :alt="t('action.donate')" />
  </el-dialog>

  <el-dialog
    v-model="manualVisible"
    :title="t('manual.title')"
    width="920px"
    class="manual-dialog"
    top="4vh"
  >
    <div v-if="manualBlocks.length === 0" class="manual-empty">
      {{ t("manual.empty") }}
    </div>
    <div v-else class="manual-content">
      <template v-for="(block, index) in manualBlocks" :key="index">
        <h1 v-if="block.type === 'h1'" class="manual-h1">{{ block.text }}</h1>
        <h2 v-else-if="block.type === 'h2'" class="manual-h2">
          {{ block.text }}
        </h2>
        <h3 v-else-if="block.type === 'h3'" class="manual-h3">
          {{ block.text }}
        </h3>
        <ul
          v-else-if="block.type === 'list' && !block.ordered"
          class="manual-list"
        >
          <li
            v-for="(item, itemIndex) in block.items"
            :key="itemIndex"
            v-html="renderInline(item)"
          />
        </ul>
        <ol
          v-else-if="block.type === 'list' && block.ordered"
          class="manual-list"
        >
          <li
            v-for="(item, itemIndex) in block.items"
            :key="itemIndex"
            v-html="renderInline(item)"
          />
        </ol>
        <blockquote
          v-else-if="block.type === 'quote'"
          class="manual-quote"
          v-html="renderInline(block.text ?? '')"
        />
        <img
          v-else-if="block.type === 'image'"
          class="manual-image"
          :src="block.src"
          :alt="block.text ?? ''"
        />
        <table v-else-if="block.type === 'table'" class="manual-table">
          <tbody>
            <tr v-for="(row, rowIndex) in block.rows" :key="rowIndex">
              <template v-for="(cell, cellIndex) in row" :key="cellIndex">
                <th
                  v-if="block.hasHeader && rowIndex === 0"
                  v-html="renderInline(cell)"
                />
                <td v-else v-html="renderInline(cell)" />
              </template>
            </tr>
          </tbody>
        </table>
        <div v-else-if="block.type === 'spacer'" class="manual-spacer"></div>
        <p
          v-else
          class="manual-paragraph"
          v-html="renderInline(block.text ?? '')"
        />
      </template>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "../app/i18n";
import { useHelpStore } from "../app/stores/help";
import qrcodeUrl from "../assets/images/qrcode.png";

interface ManualBlock {
  type:
    | "h1"
    | "h2"
    | "h3"
    | "paragraph"
    | "list"
    | "quote"
    | "image"
    | "table"
    | "spacer";
  text?: string;
  src?: string;
  ordered?: boolean;
  items?: string[];
  rows?: string[][];
  hasHeader?: boolean;
}

const { t } = useI18n();
const help = useHelpStore();

const aboutVisible = computed({
  get: () => help.aboutVisible,
  set: (value) => {
    help.aboutVisible = value;
  },
});
const donateVisible = computed({
  get: () => help.donateVisible,
  set: (value) => {
    help.donateVisible = value;
  },
});
const manualVisible = computed({
  get: () => help.manualVisible,
  set: (value) => {
    help.manualVisible = value;
  },
});

const aboutRows = computed(() => [
  { label: t("about.systemName"), value: t("about.systemNameValue") },
  { label: t("about.version"), value: t("about.versionValue") },
  { label: t("about.developer"), value: t("about.developerValue") },
  { label: t("about.support"), value: t("about.supportValue") },
]);

const manualFiles = import.meta.glob("../../docs/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;
const manualImages = import.meta.glob("../../docs/images/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

function resolveImage(path: string): string | undefined {
  const key = Object.keys(manualImages).find((item) =>
    item.endsWith(`/${path}`),
  );
  return key ? manualImages[key] : undefined;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderInline(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

function parseManual(text: string): ManualBlock[] {
  const blocks: ManualBlock[] = [];
  let tableLines: string[] = [];
  let listLines: { ordered: boolean; text: string }[] = [];

  const flushTable = (): void => {
    if (tableLines.length === 0) return;
    const rows = tableLines.map((line) =>
      line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim()),
    );
    const hasHeader =
      rows.length > 1 && rows[1].every((cell) => /^:?-{3,}:?$/.test(cell));
    if (hasHeader) rows.splice(1, 1);
    blocks.push({ type: "table", rows, hasHeader });
    tableLines = [];
  };

  const flushList = (): void => {
    if (listLines.length === 0) return;
    blocks.push({
      type: "list",
      ordered: listLines[0].ordered,
      items: listLines.map((item) => item.text),
    });
    listLines = [];
  };

  text.split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (line.startsWith("|")) {
      flushList();
      tableLines.push(raw);
      return;
    }
    flushTable();
    const unordered = /^[-*]\s+(.*)$/.exec(line);
    const ordered = /^\d+\.\s+(.*)$/.exec(line);
    if (unordered || ordered) {
      listLines.push({
        ordered: Boolean(ordered),
        text: (unordered ?? ordered)![1],
      });
      return;
    }
    flushList();
    if (!line || line.startsWith("```")) {
      if (!line) blocks.push({ type: "spacer" });
      return;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      blocks.push({
        type: level === 1 ? "h1" : level === 2 ? "h2" : "h3",
        text: heading[2],
      });
      return;
    }
    const image = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(line);
    if (image) {
      const src = resolveImage(image[2]);
      if (src) blocks.push({ type: "image", text: image[1], src });
      return;
    }
    if (line.startsWith("> ")) {
      blocks.push({ type: "quote", text: line.slice(2) });
      return;
    }
    blocks.push({ type: "paragraph", text: line });
  });
  flushTable();
  flushList();
  return blocks;
}

const manualText =
  Object.values(manualFiles).find((text) => text.includes("images/")) ?? "";
const manualBlocks = parseManual(manualText);
</script>

<style scoped>
.donate-dialog {
  max-width: 96vw;
}
.about-list {
  margin: 0;
}
.about-row {
  display: flex;
  gap: 16px;
  padding: 8px 0;
  border-bottom: 1px solid var(--border-color);
}
.about-row:last-child {
  border-bottom: 0;
}
.about-row dt {
  width: 88px;
  flex: none;
  color: var(--text-secondary);
}
.about-row dd {
  margin: 0;
  word-break: break-all;
}
.donate-message {
  margin: 0 0 16px;
  line-height: 1.7;
}
.donate-image {
  display: block;
  width: 700px;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
  padding-top: 1%;
  padding-bottom: 1%;
}
.manual-dialog :deep(.el-dialog__body) {
  padding-top: 8px;
}
.manual-content {
  max-height: 68vh;
  overflow-y: auto;
  padding-right: 8px;
}
.manual-empty {
  color: var(--text-secondary);
}
.manual-h1 {
  font-size: 22px;
  margin: 12px 0;
}
.manual-h2 {
  font-size: 18px;
  margin: 20px 0 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--border-color);
}
.manual-h3 {
  font-size: 15px;
  margin: 16px 0 6px;
}
.manual-paragraph {
  margin: 4px 0;
  line-height: 1.7;
}
.manual-list {
  margin: 4px 0 8px;
  padding-left: 24px;
  line-height: 1.7;
}
.manual-list li {
  margin: 2px 0;
}
.manual-quote {
  margin: 8px 0;
  padding: 6px 12px;
  border-left: 3px solid var(--primary-color, #409eff);
  background: var(--app-bg);
  line-height: 1.7;
}
.manual-code,
.manual-content :deep(code) {
  padding: 1px 4px;
  background: var(--app-bg);
  border-radius: 3px;
  font-size: 0.9em;
}
.manual-content :deep(strong) {
  font-weight: 600;
}
.manual-spacer {
  height: 8px;
}
.manual-image {
  display: block;
  width: 100%;
  max-width: 860px;
  margin: 8px auto 16px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
}
.manual-table {
  width: 100%;
  margin: 6px 0 12px;
  border-collapse: collapse;
  font-size: 12px;
}
.manual-table :deep(th),
.manual-table :deep(td) {
  border: 1px solid var(--border-color);
  padding: 6px 8px;
  text-align: left;
}
.manual-table :deep(th) {
  background: var(--app-bg);
  font-weight: 600;
}
</style>
