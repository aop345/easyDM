import { computed } from "vue";
import type { Component } from "vue";
import { ElMessage } from "element-plus";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BadgeCheck,
  CircleHelp,
  Copy,
  Database,
  FilePlus2,
  FileText,
  FolderClock,
  FolderOpen,
  GitBranch,
  FileInput,
  Heart,
  Image as ImageIcon,
  Info,
  Keyboard,
  LayoutGrid,
  List,
  LogOut,
  Maximize,
  MousePointer2,
  Package,
  PaintBucket,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Redo2,
  Save,
  Scissors,
  Search,
  Settings,
  Sparkles,
  Table2,
  Trash2,
  Undo2,
  Wrench,
  ZoomIn,
  ZoomOut,
} from "lucide-vue-next";
import { createColumn, createColumnType, createTable } from "../model/factory";
import { getNativeType, getSupportedTableTypes } from "../model/dialect";
import {
  confirmUnsavedBeforeAction,
  createBlankProject,
  openProjectAtPath,
  openProjectByDialog,
  saveCurrentProject,
} from "./services/project-actions";
import { useTableOperations } from "./services/table-operation-service";
import { useCanvasStore } from "./stores/canvas";
import { useDiagramStore } from "./stores/diagram";
import { useEngineeringStore } from "./stores/engineering";
import { useExportStore } from "./stores/export";
import { useExplorerStore } from "./stores/explorer";
import { useHelpStore } from "./stores/help";
import { useLayoutStore } from "./stores/layout";
import { useProjectStore } from "./stores/project";
import { useReverseEngineeringStore } from "./stores/reverseEngineering";
import { useSelectionStore } from "./stores/selection";
import { useSettingsStore } from "./stores/settings";
import { useSqlImportStore } from "./stores/sqlImport";
import { useValidationStore } from "./stores/validation";
import { formatShortcut, matchesShortcut } from "./shortcuts";
import { DEFAULT_SHORTCUTS } from "./shortcut-catalog";
import { useI18n } from "./i18n";

/**
 * 菜单、工具栏与快捷键共用的动作 ID 白名单。
 */
export const ACTION_IDS = [
  "newProject",
  "openProject",
  "saveProject",
  "saveAs",
  "exportSql",
  "exportImages",
  "recentProjects",
  "exitApp",
  "undo",
  "redo",
  "cut",
  "copy",
  "paste",
  "delete",
  "selectAll",
  "find",
  "quickSearch",
  "newTable",
  "newRelationship",
  "newIndex",
  "validateModel",
  "modelProperties",
  "toggleLeft",
  "toggleRight",
  "toggleBottom",
  "toggleAI",
  "zoomIn",
  "zoomOut",
  "fitCanvas",
  "resetLayout",
  "manageConnections",
  "projectConnections",
  "forwardEngineering",
  "reverseEngineering",
  "importSql",
  "databaseType",
  "aiAssistant",
  "settings",
  "shortcuts",
  "viewLogs",
  "help",
  "about",
  "donate",
  "autoLayout",
  "selectTool",
  "relationTool",
  "createTableTool",
  "paintTool",
] as const;

export type ActionId = (typeof ACTION_IDS)[number];

export interface WorkspaceAction {
  id: ActionId;
  label: string;
  icon: Component;
  shortcut?: string;
  disabled: boolean;
  checked?: boolean;
  run: () => void;
}

export interface MenuItemDefinition {
  id: ActionId;
  divided?: boolean;
}

export interface MenuDefinition {
  id: string;
  label: string;
  items: MenuItemDefinition[];
}

/**
 * 菜单结构只引用动作 ID，不绑定具体实现。
 */
export const MENUS: MenuDefinition[] = [
  {
    id: "file",
    label: "文件",
    items: [
      { id: "newProject" },
      { id: "openProject" },
      { id: "saveProject" },
      { id: "saveAs" },
      { id: "exportSql", divided: true },
      { id: "exportImages" },
      { id: "recentProjects", divided: true },
      { id: "exitApp", divided: true },
    ],
  },
  {
    id: "edit",
    label: "编辑",
    items: [
      { id: "undo" },
      { id: "redo" },
      { id: "cut", divided: true },
      { id: "copy" },
      { id: "paste" },
      { id: "delete", divided: true },
      { id: "selectAll" },
      { id: "find", divided: true },
      { id: "quickSearch" },
    ],
  },
  {
    id: "view",
    label: "视图",
    items: [
      { id: "toggleLeft" },
      { id: "toggleRight" },
      { id: "toggleBottom" },
      { id: "toggleAI", divided: true },
      { id: "zoomIn" },
      { id: "zoomOut" },
      { id: "fitCanvas" },
      { id: "resetLayout", divided: true },
    ],
  },
  {
    id: "database",
    label: "数据库",
    items: [
      { id: "projectConnections" },
      { id: "forwardEngineering", divided: true },
      { id: "reverseEngineering" },
      { id: "importSql" },
    ],
  },
  {
    id: "tools",
    label: "工具",
    items: [
      { id: "aiAssistant" },
      { id: "settings", divided: true },
      { id: "shortcuts" },
      { id: "viewLogs" },
    ],
  },
  {
    id: "help",
    label: "帮助",
    items: [{ id: "help" }, { id: "about" }],
  },
  {
    id: "donate",
    label: "donate",
    items: [],
  },
];

export interface ToolbarGroup {
  id: string;
  actions: ActionId[];
}

/**
 * 工具栏分组只描述展示顺序，禁用态由动作状态派生。
 */
export const TOOLBAR_GROUPS: ToolbarGroup[] = [
  { id: "project", actions: ["saveProject"] },
  { id: "edit", actions: ["undo", "redo"] },
  { id: "model", actions: ["newTable", "newRelationship"] },
  { id: "canvas", actions: ["autoLayout", "fitCanvas"] },
  {
    id: "engineering",
    actions: ["forwardEngineering", "reverseEngineering", "importSql"],
  },
  { id: "assistant", actions: ["validateModel", "aiAssistant"] },
];

export function useWorkspaceActions() {
  const project = useProjectStore();
  const canvas = useCanvasStore();
  const diagramStore = useDiagramStore();
  const explorer = useExplorerStore();
  const engineering = useEngineeringStore();
  const exportStore = useExportStore();
  const help = useHelpStore();
  const reverseEngineering = useReverseEngineeringStore();
  const sqlImport = useSqlImportStore();
  const layout = useLayoutStore();
  const selection = useSelectionStore();
  const settings = useSettingsStore();
  const validation = useValidationStore();
  const tableOperations = useTableOperations();
  const { t } = useI18n();
  const menus = computed<MenuDefinition[]>(() =>
    MENUS.map((menu) => ({
      ...menu,
      label: t(`menu.${menu.id}` as Parameters<typeof t>[0]),
    })),
  );

  const notifyPending = (label: string): void => {
    ElMessage.info(`${label}将在后续阶段接入`);
  };

  const notifyProjectResult = (result: {
    success: boolean;
    message: string;
  }): void => {
    if (
      result.message === t("unsaved.cancelled") ||
      result.message.includes("取消")
    ) {
      return;
    }
    if (result.success) {
      ElMessage.success(result.message);
    } else {
      ElMessage.warning(result.message);
    }
  };

  const requireDocument = (label: string, task: () => void): void => {
    if (!project.document) {
      ElMessage.warning(`请先新建或打开项目，再执行“${label}”。`);
      return;
    }
    task();
  };

  const confirmAndQuit = async (): Promise<void> => {
    if (!(await confirmUnsavedBeforeAction())) {
      return;
    }
    const host = (
      globalThis as unknown as {
        __EASYDM_FILES__?: { quitApp?: () => Promise<void> | void };
      }
    ).__EASYDM_FILES__;
    if (host?.quitApp) {
      await host.quitApp();
    } else {
      window.close();
    }
  };

  const actions = computed(
    (): Record<ActionId, WorkspaceAction> => ({
      newProject: {
        id: "newProject",
        label: t("action.newProject"),
        icon: FilePlus2,
        shortcut: formatShortcut("N"),
        disabled: false,
        run: () => {
          void createBlankProject().then(notifyProjectResult);
        },
      },
      openProject: {
        id: "openProject",
        label: t("action.openProject"),
        icon: FolderOpen,
        shortcut: formatShortcut("O"),
        disabled: false,
        run: () => {
          void openProjectByDialog().then(notifyProjectResult);
        },
      },
      saveProject: {
        id: "saveProject",
        label: t("action.saveProject"),
        icon: Save,
        shortcut: formatShortcut("S"),
        disabled: !project.document,
        run: () =>
          requireDocument("保存", () => {
            void saveCurrentProject(false).then(notifyProjectResult);
          }),
      },
      saveAs: {
        id: "saveAs",
        label: t("action.saveAs"),
        icon: Save,
        shortcut: formatShortcut("S", true),
        disabled: !project.document,
        run: () =>
          requireDocument("另存为", () => {
            void saveCurrentProject(true).then(notifyProjectResult);
          }),
      },
      exportSql: {
        id: "exportSql",
        label: t("action.exportSql"),
        icon: ArrowDownToLine,
        disabled: !project.document,
        run: () =>
          requireDocument(t("action.exportSql"), () =>
            exportStore.openSqlDialog(),
          ),
      },
      exportImages: {
        id: "exportImages",
        label: t("action.exportImages"),
        icon: ImageIcon,
        disabled: !project.document,
        run: () =>
          requireDocument(t("action.exportImages"), () =>
            exportStore.openImageDialog(),
          ),
      },
      recentProjects: {
        id: "recentProjects",
        label: t("action.recentProjects"),
        icon: FolderClock,
        disabled: settings.recentProjects.length === 0,
        run: () => {
          const path = settings.recentProjects[0];
          if (path) {
            void openProjectAtPath(path).then(notifyProjectResult);
          }
        },
      },
      exitApp: {
        id: "exitApp",
        label: t("action.exitApp"),
        icon: LogOut,
        disabled: false,
        run: () => {
          void confirmAndQuit();
        },
      },
      undo: {
        id: "undo",
        label: t("action.undo"),
        icon: Undo2,
        shortcut: formatShortcut("Z"),
        disabled: !project.canUndo,
        run: () => {
          project.undo();
        },
      },
      redo: {
        id: "redo",
        label: t("action.redo"),
        icon: Redo2,
        shortcut: formatShortcut("Z", true),
        disabled: !project.canRedo,
        run: () => {
          project.redo();
        },
      },
      cut: {
        id: "cut",
        label: t("action.cut"),
        icon: Scissors,
        shortcut: formatShortcut("X"),
        disabled: selection.selection.kind === "none",
        run: () => notifyPending("剪切"),
      },
      copy: {
        id: "copy",
        label: t("action.copy"),
        icon: Copy,
        shortcut: formatShortcut("C"),
        disabled: selection.selectedTableIds.length === 0,
        run: () => canvas.requestCopy(),
      },
      paste: {
        id: "paste",
        label: t("action.paste"),
        icon: Package,
        shortcut: formatShortcut("V"),
        disabled:
          !diagramStore.activeDiagram || canvas.copiedTables.length === 0,
        run: () => canvas.requestPaste(),
      },
      delete: {
        id: "delete",
        label: t("action.delete"),
        icon: Trash2,
        shortcut: "Delete",
        disabled: selection.selection.kind === "none",
        run: () => canvas.requestDelete(),
      },
      selectAll: {
        id: "selectAll",
        label: t("action.selectAll"),
        icon: MousePointer2,
        shortcut: formatShortcut("A"),
        disabled: !diagramStore.activeDiagram,
        run: () => canvas.requestSelectAll(),
      },
      find: {
        id: "find",
        label: t("action.find"),
        icon: Search,
        shortcut: formatShortcut("F"),
        disabled: false,
        run: () => explorer.focusSearch(),
      },
      quickSearch: {
        id: "quickSearch",
        label: t("action.quickSearch"),
        icon: Search,
        shortcut: formatShortcut("K"),
        disabled: false,
        run: () => explorer.focusSearch(),
      },
      newTable: {
        id: "newTable",
        label: t("action.newTable"),
        icon: Table2,
        disabled: !project.document,
        run: () =>
          requireDocument("新建表", () => {
            const model = project.model;
            const schemaId = model?.schemas[0]?.id;
            if (!model || !schemaId || !diagramStore.activeDiagramId) {
              ElMessage.warning("请先打开一张 ER 图，再新建表。");
              return;
            }
            const table = createTable({
              schemaId,
              name: `table_${model.tables.length + 1}`,
              comment: "",
              tableType: getSupportedTableTypes(model.databaseType)[0],
            });
            const column = createColumn({
              tableId: table.id,
              name: "id",
              type: createColumnType(
                "bigint",
                getNativeType(model.databaseType, "bigint"),
                { unsigned: model.databaseType === "mysql" },
              ),
              nullable: false,
              order: 0,
            });
            table.columnIds = [column.id];
            tableOperations.createTable(table, [column]);
          }),
      },
      newRelationship: {
        id: "newRelationship",
        label: t("action.newRelationship"),
        icon: GitBranch,
        disabled: !project.document,
        run: () => canvas.openRelationshipWizard(),
      },
      newIndex: {
        id: "newIndex",
        label: t("action.newIndex"),
        icon: List,
        disabled: !project.document,
        run: () => requireDocument("新建索引", () => notifyPending("新建索引")),
      },
      validateModel: {
        id: "validateModel",
        label: t("action.validateModel"),
        icon: BadgeCheck,
        disabled: !project.document,
        run: () =>
          requireDocument("模型校验", () => {
            validation.refreshFromProject(project.document);
            ElMessage[validation.valid ? "success" : "warning"](
              validation.valid
                ? "模型校验通过"
                : `发现 ${validation.errorCount} 个错误`,
            );
          }),
      },
      modelProperties: {
        id: "modelProperties",
        label: t("action.modelProperties"),
        icon: FileText,
        disabled: !project.document,
        run: () =>
          requireDocument("ER 图属性", () => {
            if (!diagramStore.activeDiagramId && project.diagrams.length > 0) {
              diagramStore.openDiagram(project.diagrams[0].id);
            }
            selection.clear();
            diagramStore.setInspectorTab("properties");
          }),
      },
      toggleLeft: {
        id: "toggleLeft",
        label: t("action.toggleLeft"),
        icon: PanelLeft,
        disabled: false,
        checked: layout.leftVisible,
        run: () => layout.setLeftVisible(!layout.leftVisible),
      },
      toggleBottom: {
        id: "toggleBottom",
        label: t("action.toggleBottom"),
        icon: PanelBottom,
        disabled: false,
        checked: layout.bottomVisible,
        run: () => layout.setBottomVisible(!layout.bottomVisible),
      },
      toggleRight: {
        id: "toggleRight",
        label: t("action.toggleRight"),
        icon: PanelRight,
        disabled: false,
        checked: layout.rightVisible,
        run: () => layout.setRightVisible(!layout.rightVisible),
      },
      toggleAI: {
        id: "toggleAI",
        label: t("action.toggleAI"),
        icon: Sparkles,
        disabled: false,
        checked: layout.rightVisible && diagramStore.inspectorTab === "ai",
        run: () => {
          layout.setRightVisible(true);
          diagramStore.setInspectorTab("ai");
        },
      },
      zoomIn: {
        id: "zoomIn",
        label: t("action.zoomIn"),
        icon: ZoomIn,
        shortcut: formatShortcut("+"),
        disabled: !diagramStore.activeDiagram,
        run: () => canvas.requestZoom(0.2),
      },
      zoomOut: {
        id: "zoomOut",
        label: t("action.zoomOut"),
        icon: ZoomOut,
        shortcut: formatShortcut("-"),
        disabled: !diagramStore.activeDiagram,
        run: () => canvas.requestZoom(-0.2),
      },
      fitCanvas: {
        id: "fitCanvas",
        label: t("action.fitCanvas"),
        icon: Maximize,
        shortcut: formatShortcut("0"),
        disabled: !diagramStore.activeDiagram,
        run: () => canvas.requestFit(),
      },
      resetLayout: {
        id: "resetLayout",
        label: t("action.resetLayout"),
        icon: LayoutGrid,
        disabled: false,
        run: () => {
          layout.reset();
          ElMessage.success("工作区布局已恢复默认");
        },
      },
      manageConnections: {
        id: "manageConnections",
        label: t("action.manageConnections"),
        icon: Database,
        disabled: false,
        run: () => settings.openSettingsWindow("database"),
      },
      projectConnections: {
        id: "projectConnections",
        label: t("action.databaseManagement"),
        icon: Database,
        disabled: !project.document,
        run: () =>
          requireDocument("数据库管理", () =>
            settings.openSettingsWindow("database", "project"),
          ),
      },
      forwardEngineering: {
        id: "forwardEngineering",
        label: t("action.forwardEngineering"),
        icon: ArrowUpFromLine,
        disabled: !project.document,
        run: () => requireDocument("正向工程", () => engineering.openWizard()),
      },
      reverseEngineering: {
        id: "reverseEngineering",
        label: t("action.reverseEngineering"),
        icon: ArrowDownToLine,
        disabled: false,
        run: () => reverseEngineering.openWizard(),
      },
      importSql: {
        id: "importSql",
        label: t("action.importSql"),
        icon: FileInput,
        disabled: !project.document,
        run: () =>
          requireDocument(t("action.importSql"), () => sqlImport.openWizard()),
      },
      databaseType: {
        id: "databaseType",
        label: t("action.databaseType"),
        icon: Database,
        disabled: !project.document,
        run: () => settings.openSettingsWindow("database"),
      },
      aiAssistant: {
        id: "aiAssistant",
        label: t("action.toggleAI"),
        icon: Sparkles,
        disabled: false,
        run: () => {
          layout.setRightVisible(true);
          diagramStore.setInspectorTab("ai");
          ElMessage.info("已打开 AI 助手");
        },
      },
      settings: {
        id: "settings",
        label: t("action.settings"),
        icon: Settings,
        disabled: false,
        run: () => settings.openSettingsWindow("general"),
      },
      shortcuts: {
        id: "shortcuts",
        label: t("action.shortcuts"),
        icon: Keyboard,
        disabled: false,
        run: () => settings.openSettingsWindow("shortcuts"),
      },
      viewLogs: {
        id: "viewLogs",
        label: t("action.viewLogs"),
        icon: FileText,
        disabled: false,
        run: () => {
          layout.setBottomVisible(true);
          layout.setBottomTab("logs");
        },
      },
      help: {
        id: "help",
        label: t("action.help"),
        icon: CircleHelp,
        disabled: false,
        run: () => help.openManual(),
      },
      about: {
        id: "about",
        label: t("action.about"),
        icon: Info,
        disabled: false,
        run: () => help.openAbout(),
      },
      donate: {
        id: "donate",
        label: t("action.donate"),
        icon: Heart,
        disabled: false,
        run: () => help.openDonate(),
      },
      autoLayout: {
        id: "autoLayout",
        label: t("action.autoLayout"),
        icon: LayoutGrid,
        disabled: !diagramStore.activeDiagram,
        run: () => canvas.requestAutoLayout(),
      },
      selectTool: {
        id: "selectTool",
        label: t("action.selectTool"),
        icon: MousePointer2,
        shortcut: formatShortcut("V", false, false),
        disabled: false,
        run: () => canvas.setTool("select"),
      },
      relationTool: {
        id: "relationTool",
        label: t("action.relationTool"),
        icon: GitBranch,
        shortcut: formatShortcut("R", false, false),
        disabled: false,
        run: () => canvas.setTool("relation"),
      },
      createTableTool: {
        id: "createTableTool",
        label: t("action.createTableTool"),
        icon: Table2,
        shortcut: formatShortcut("T", false, false),
        disabled: false,
        run: () => canvas.setTool("createTable"),
      },
      paintTool: {
        id: "paintTool",
        label: t("action.paintTool"),
        icon: PaintBucket,
        shortcut: formatShortcut("B", false, false),
        disabled: false,
        run: () => canvas.setTool("paint"),
      },
    }),
  );

  const runAction = (id: string): void => {
    if (id.startsWith("openRecent:")) {
      const path = id.slice("openRecent:".length);
      void openProjectAtPath(path).then(notifyProjectResult);
      return;
    }
    const action = actions.value[id as ActionId];
    if (!action) {
      ElMessage.warning(`未知操作：${id}`);
      return;
    }
    if (action.disabled) {
      ElMessage.warning(`“${action.label}”当前不可用`);
      return;
    }
    action.run();
  };

  const handleKeydown = (event: KeyboardEvent): boolean => {
    for (const [id, spec] of Object.entries(DEFAULT_SHORTCUTS)) {
      if (
        !matchesShortcut(
          event,
          spec.key,
          spec.shift ?? false,
          spec.modifier ?? true,
        )
      ) {
        continue;
      }
      const action = actions.value[id as ActionId];
      if (!action || action.disabled) {
        continue;
      }
      if (
        (id === "copy" || id === "cut") &&
        (window.getSelection()?.toString() ?? "").length > 0
      ) {
        continue;
      }
      event.preventDefault();
      runAction(id as ActionId);
      return true;
    }
    return false;
  };

  return { actions, menus, runAction, handleKeydown };
}
