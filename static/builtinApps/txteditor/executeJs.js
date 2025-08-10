export async function executeJs(
  code,
  writeLine,
  signal,
  _global = { test: {} },
) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new DOMException('Execution aborted', 'AbortError'))
    }

    const formatForDisplay = (value) => {
      if (typeof value === 'undefined') return 'undefined'
      if (value === null) return 'null'
      if (typeof value === 'object') {
        try {
          return JSON.stringify(value, null, 2)
        } catch (e) {
          return '[Unserializable Object]'
        }
      }
      return String(value)
    }

    const workerScript = `
Object.assign(globalThis, ${JSON.stringify(_global)})
self.onmessage = async (event) => {
    const userCode = event.data;
    ['log', 'warn', 'error', 'info', 'debug'].forEach(method => {
        const originalConsole = console[method];
        console[method] = (...args) => {
            self.postMessage({ type: 'console', method, data: args });
            originalConsole.apply(console, args);
        };
    });
    const timers = new Map()
    // Implement console.time and console.timeEnd from scratch.
    console.time = (label = 'default') => {
        if (timers.has(label)) {
            // Mimic native behavior for duplicate labels.
            self.postMessage({ type: 'console', method: 'warn', data: [
                \`Timer '\${label}' already exists.\`] });
            return;
        }
        timers.set(label, performance.now());
    };

    console.timeEnd = (label = 'default') => {
        const startTime = timers.get(label);
        if (startTime) {
            const duration = performance.now() - startTime;
            // The output format is standardized as "label: 123.45ms".
            self.postMessage({ type: 'console', method: 'log', data: [
                \`	\${label}: 	\${duration.toFixed(3)}ms\`
            ] });
            timers.delete(label);
        } else {
            // Mimic native behavior for non-existent labels.
            self.postMessage({ type: 'console', method: 'warn', data: [
                \`Timer '	\${label}' does not exist.\`] });
        }
    }
    try {
        const executeCode = async code => {
            const promise = new Function('return (async () => {' + code + '})()')();
            const result = await promise;
            self.postMessage({ type: 'result', data: result });
        }
        try {
            await executeCode(userCode)
        } catch (e) {
            if (e.toString() !== "SyntaxError: Unexpected token 'export'") {
                throw e
            }
            fixedCode = userCode.replaceAll(/(^|\\n)\\s*export\\s+(default\\s+)?/g, '')
            await executeCode(fixedCode)
        }
    } catch (e) {
        self.postMessage({ type: 'error', data: { message: e.message, stack: e.stack } });
    } finally {
        self.postMessage({ type: 'done' });
    }
};
`

    const blob = new Blob([workerScript], { type: 'application/javascript' })
    const workerURL = URL.createObjectURL(blob)
    const worker = new Worker(workerURL)

    let finalResult = undefined
    let executionError = null

    const cleanup = () => {
      signal?.removeEventListener('abort', handleAbort)
      worker.terminate()
      URL.revokeObjectURL(workerURL)
    }

    const handleAbort = () => {
      cleanup()
      const abortError = new DOMException('Execution aborted', 'AbortError')
      reject(abortError)
    }

    signal?.addEventListener('abort', handleAbort)

    worker.onmessage = (event) => {
      let { type, method, data } = event.data
      switch (type) {
        case 'result':
          data = [data]
        case 'console':
          writeLine(data.map(formatForDisplay).join(' '))
          break
        case 'error':
          executionError = new Error(data.message)
          executionError.stack = data.stack
          writeLine('Error: ' + data.message)
          break
        case 'done':
          cleanup()
          if (executionError) {
            reject(executionError)
          } else {
            resolve(finalResult)
          }
          break
      }
    }

    worker.onerror = (error) => {
      error.preventDefault()
      const errorMessage = 'Critical worker error: ' + error.message
      writeLine(errorMessage)
      cleanup()
      reject(new Error(errorMessage))
    }

    worker.postMessage(code)
  })
}
