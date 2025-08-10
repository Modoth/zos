const prompts = [
  'Complete the functionality this file',
  'Finding and fixing bugs in the code.',
  "Refactor and optimizing the code for brevity and performance like a seasoned, top-tier programmer with decades of experience. And adhering to Google's coding standards.",
]
export default class {
  constructor() {
    this.fullname = 'optimize'
    this.dataProperties = {
      problemAndSolutionDescription: {
        type: 'string',
        required: true,
      },
    }
  }

  async buildPrompt(sb, { count }, { agent }) {
    sb.push(...prompts.slice(0, count ?? 1))
  }

  async handleData(data, _, { agent }) {
    return '**问题与方案**\n\n' + data.problemAndSolutionDescription
  }
}
