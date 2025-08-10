const translations = {
  'zh-CN': {
    save: '保存',
    undo: '撤销',
    redo: '重做',
    load: '加载',
    newProject: '新建项目',
    projectName: '项目名称',
    description: '描述',
    addDirectory: '添加目录',
    addFile: '添加文件',
    addVariable: '添加变量',
    addFunction: '添加函数',
    addClass: '添加类',
    addMethod: '添加方法',
    addField: '添加字段',
    remove: '删除',
    rename: '重命名',
    name: '名称',
    type: '类型',
    signature: '签名',
    properties: '属性',
    visualEditor: '可视化编辑器',
    navigation: '导航',
    files: '文件',
    methods: '方法',
    fields: '字段',
    fold: '折叠',
    unfold: '展开',
    rearrange: '重新排列',
  },
  'en-US': {
    save: 'Save',
    load: 'Load',
    newProject: 'New Project',
    projectName: 'Project Name',
    description: 'Description',
    addDirectory: 'Add Directory',
    addFile: 'Add File',
    addVariable: 'Add Variable',
    addFunction: 'Add Function',
    addClass: 'Add Class',
    addMethod: 'Add Method',
    addField: 'Add Field',
    remove: 'Remove',
    rename: 'Rename',
    name: 'Name',
    type: 'Type',
    signature: 'Signature',
    properties: 'Properties',
    visualEditor: 'Visual Editor',
    navigation: 'Navigation',
    files: 'Files',
    methods: 'Methods',
    fields: 'Fields',
    fold: 'Fold',
    unfold: 'Unfold',
    rearrange: 'Rearrange',
  },
}

class I18n {
  constructor(locale = 'zh-CN') {
    this.locale = translations[locale] ? locale : 'en-US'
    this.messages = translations[this.locale]
  }

  t(key) {
    return this.messages[key] || key
  }
}

export const i18n = new I18n(navigator.language)
