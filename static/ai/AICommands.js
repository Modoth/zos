import AIPrompts from './AIPrompts.js'
import ProjectCommand from './ProjectCommand.js'
import OptimizeCommand from './OptimizeCommand.js'
import ManualResponseCommand from './ManualResponseCommand.js'
export default {
  ...AIPrompts,
  FilePathCommand: class {
    constructor() {
      this.fullname = 'filepath'
      this.shortname = this.fullname[0]
    }

    async buildPrompt(sb, _, { agent }) {
      const fileName = await agent.getName()
      sb.push(`the file name is ${fileName}`)
    }
  },

  ReadCommand: class {
    constructor() {
      this.fullname = 'read'
      this.shortname = this.fullname[0]
    }

    async buildPrompt(sb, { values }, { agent }) {
      if (!values?.length) {
        const fileContent = await agent.getAll()
        sb.push(`the content is as follows:
\`\`\`
${fileContent}
\`\`\`
`)
        return
      }
      for (let relativePath of values) {
        relativePath = relativePath.replace(/^(\.\/)*/, '')
        let recursive = false
        let folder = false
        let dir
        if (relativePath.endsWith('/**') || relativePath === '**') {
          recursive = true
          dir = relativePath.slice(0, -'/**'.length)
        } else if (relativePath.endsWith('/*') || relativePath === '*') {
          dir = relativePath.slice(0, -'/*'.length)
          folder = true
        }
        if (dir === '.') {
          dir = undefined
        }
        if (folder || recursive) {
          const files = (await agent.fs.readDir({ dir, recursive })).filter(
            (f) => !f.startsWith('.') && !f.includes('/.'),
          )
          await this.buildPrompt(sb, { values: files }, { agent })
          continue
        }
        if (relativePath === '.') {
          relativePath = await agent.getName()
        }
        const content = await agent.fs.read(relativePath)
        sb.push(`the file ${relativePath} as follows:
\`\`\`
${content}
\`\`\`
`)
      }
    }
  },

  SelectCommand: class {
    constructor() {
      this.fullname = 'select'
      this.shortname = this.fullname[0]
    }

    async buildPrompt(sb, _, { agent }) {
      const selection = await agent.getSelection()
      sb.push(`the selection is as follows:
\`\`\`
${selection}
\`\`\``)
    }
  },

  WriteCommand: class {
    constructor() {
      this.fullname = 'write'
      this.shortname = this.fullname[0]
      this.dataProperties = {
        fileContent: {
          type: 'string',
          required: true,
        },
      }
    }

    // async handleThunk(thunk){

    // }

    async handleData(data, _, { agent }) {
      const fileContent = data?.fileContent
      if (!fileContent) {
        return
      }
      await agent.setAll(fileContent)
    }
  },

  InsertCommand: class {
    constructor() {
      this.fullname = 'insert'
      this.shortname = this.fullname[0]
      this.dataProperties = {
        fileContent: {
          type: 'string',
          required: true,
        },
      }
    }

    async handleData(data, _, { agent }) {
      const fileContent = data?.fileContent
      if (!fileContent) {
        return
      }
      await agent.setSelection(fileContent)
    }
  },

  ProjectCommand,
  OptimizeCommand,
  ManualResponseCommand,
}
