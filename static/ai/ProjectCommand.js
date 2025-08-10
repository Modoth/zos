import prePrompt from './createProjectPrompt.js'
const diffDataProperties = {
  modifiedFiles: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        relativePath: {
          type: 'string',
        },
        contentOrDiff: {
          type: 'string',
        },
        isDiff: {
          type: 'boolean',
        },
      },
      required: ['relativePath', 'contentOrDiff', 'isDiff'],
      propertyOrdering: ['relativePath', 'contentOrDiff', 'isDiff'],
    },
    required: true,
  },
}
const fullDataProperties = {
  modifiedFiles: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        relativePath: {
          type: 'string',
        },
        content: {
          type: 'string',
        },
      },
      required: ['relativePath', 'content'],
      propertyOrdering: ['relativePath', 'content'],
    },
    required: true,
  },
}
export default class {
  constructor() {
    this.fullname = 'project'
    this.shortname = this.fullname[0]
    this.dataProperties = fullDataProperties
  }

  async isProjectPromptFile(agent) {
    const filename = await agent.getName()
    return filename.endsWith('.pdesc') || filename.includes('.pdesc.')
  }

  async buildPrompt(sb, { count }, { agent }) {
    const selection =
      agent.getSelection && (await this.isProjectPromptFile(agent))
        ? (await agent.getSelection())
            .split('\n')
            .filter((i) => !i.startsWith('# '))
            .join('\n')
        : undefined
    sb.unshift(...prePrompt.slice(0, count ?? 1))
    sb.push(selection)
  }

  async handleData(data, { count }, { agent }) {
    if (
      (data.modifiedFiles ?? data.files)?.length > 0 &&
      (await this.isProjectPromptFile(agent))
    ) {
      await agent.backupProject?.(!(count > 1))
    }
    const sb = ['**文件修改**']
    for (const {
      relativePath,
      content,
      contentOrDiff,
      isDiff,
    } of data.modifiedFiles ?? data.files ?? []) {
      await agent.fs.write(relativePath, contentOrDiff ?? content, isDiff)
      sb.push(`- ${relativePath}(${(contentOrDiff ?? content).length})`)
    }
    return sb.filter(Boolean).join('\n') + '\n'
  }
}
