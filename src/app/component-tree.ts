export interface ComponentNode {
  id: string
  responsibility: string
  children?: ComponentNode[]
}

/**
 * 组件职责树，用于约束跨层访问与定位。
 */
export const COMPONENT_TREE: ComponentNode = {
  id: 'App',
  responsibility: '挂载全局插件与路由式页面切换，不持有业务模型。',
  children: [
    {
      id: 'AppLayout',
      responsibility: '组织标题栏、菜单栏、工具栏、工作区、底部面板与状态栏。',
      children: [
        { id: 'AppTitleBar', responsibility: '展示项目名、保存状态与窗口控制，不直接保存文件。' },
        { id: 'AppMenuBar', responsibility: '展示菜单项并触发 Command 或打开独立页面。' },
        { id: 'AppToolbar', responsibility: '展示高频操作按钮，禁用态由状态派生。' },
        {
          id: 'MainWorkspace',
          responsibility: '管理左右面板与中央画布区域的尺寸和可见性。',
          children: [
            {
              id: 'LeftExplorer',
              responsibility: '承载项目结构、数据库对象与全局搜索三个标签。',
              children: [
                { id: 'ProjectTree', responsibility: '展示 PDM、Diagram、Table、Relationship 与 Index 树。' },
                { id: 'DiagramTree', responsibility: '展示 ER 图列表并触发打开、重命名与排序。' },
                { id: 'TableExplorer', responsibility: '展示表对象列表并处理拖入当前图。' },
                { id: 'GlobalSearch', responsibility: '展示搜索输入与结果，定位由 LocatorService 完成。' }
              ]
            },
            {
              id: 'CenterWorkspace',
              responsibility: '承载 ER 图标签页与画布编辑器。',
              children: [
                { id: 'DiagramTabs', responsibility: '管理多 ER 图标签与修改标识。' },
                {
                  id: 'DiagramEditor',
                  responsibility: '组合画布、节点、连线与画布工具，只读写 Diagram 布局。',
                  children: [
                    { id: 'DiagramCanvas', responsibility: '负责缩放、平移、框选与节点容器渲染。' },
                    { id: 'TableNode', responsibility: '渲染表字段、类型与 PK/FK 标记，不编辑 PDM。' },
                    { id: 'RelationshipEdge', responsibility: '根据外键派生结果渲染连线。' },
                    { id: 'CanvasToolbar', responsibility: '提供选择、关系、缩放、适应与网格等画布工具。' }
                  ]
                }
              ]
            },
            {
              id: 'RightInspector',
              responsibility: '承载属性与 AI 助手标签，切换标签不清除画布选择。',
              children: [
                { id: 'PropertyPanel', responsibility: '根据选中状态展示 Diagram、表、字段、关系或批量属性。' },
                { id: 'AIAssistantPanel', responsibility: '展示 AI 对话、Diff 与确认操作，未确认不得修改 PDM。' }
              ]
            }
          ]
        },
        {
          id: 'BottomPanel',
          responsibility: '承载问题、SQL 预览与操作日志三个标签。',
          children: [
            { id: 'ProblemsPanel', responsibility: '展示校验问题并支持点击定位对象。' },
            { id: 'SqlPreviewPanel', responsibility: '只读展示 SQL，不执行 SQL。' },
            { id: 'OperationLogPanel', responsibility: '只读展示操作日志，不作为撤销数据源。' }
          ]
        },
        { id: 'StatusBar', responsibility: '展示数据库类型、当前图、对象计数、问题数与缩放比例。' }
      ]
    },
    { id: 'WelcomePage', responsibility: '无项目时的欢迎页，提供新建、打开与逆向导入入口。' },
    { id: 'ForwardEngineeringWizard', responsibility: '正向工程四步向导，只生成与导出 SQL。' },
    { id: 'ReverseEngineeringWizard', responsibility: '逆向工程四步向导，导入失败不产生不完整项目文件。' },
    { id: 'TableEditor', responsibility: '表结构编辑辅助组件，属性最终通过 Command 写入 Model Core。' },
    { id: 'RelationshipEditor', responsibility: '外键字段映射编辑辅助组件，创建关系走统一 Model Core 操作。' },
    { id: 'SettingsWindow', responsibility: '独立设置页面，不保存密码与 API Key 明文。' }
  ]
}

/**
 * 组件边界说明，指导结构变更时的依赖检查。
 */
export const COMPONENT_BOUNDARIES = {
  modelAccess: '组件不得维护第二份 PDM 数据，结构修改必须调用 Command 与 Model Core。',
  layoutAccess: 'Diagram 组件只修改当前图布局，结构变更通过 Command 委托 Model Core。',
  projectSave: '项目保存统一调用 Project Service，组件不得直接写项目文件。',
  settings: '设置与项目文件分离，敏感凭据只写入 OS 凭据存储。',
  history: '撤销重做由 Command 栈驱动，操作日志不作为历史数据源。'
}

export function collectComponentIds(node: ComponentNode = COMPONENT_TREE): string[] {
  return [node.id, ...(node.children ?? []).flatMap((child) => collectComponentIds(child))]
}
