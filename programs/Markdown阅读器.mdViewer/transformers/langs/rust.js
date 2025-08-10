import RemoteExecuterBase from './RemoteExecuterBase.js'

class RustExecuter extends RemoteExecuterBase {
  getPrompt(id) {
    return id === 1 ? 'Welcome to evcxr. For help, type :help\n' : ''
    // return `\nIn[${id}]:= `
  }

  getArgs(env) {
    switch (env) {
      default:
        return {
          decode: (i) => i,
          args: ['exec', 'evcxr'],
          wrapCode: (code, endOfBlock) =>
            `${code}\nprintln!("${endOfBlock}");\n`,
        }
    }
    return
  }
}

export default RustExecuter
