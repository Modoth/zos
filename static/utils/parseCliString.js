export function parseCliString(inputString, shortnameMap = {}) {
  const transformParams = (params) => {
    const finalParams = {};
    for (const key in params) {
      const arr = params[key];
      const actualValues = arr.filter(v => v !== true);
      if (actualValues.length > 0) {
        finalParams[key] = { values: actualValues };
      } else {
        const flagCount = arr.length;
        if (flagCount === 1) {
          finalParams[key] = {};
        } else {
          finalParams[key] = { count: flagCount };
        }
      }
    }
    return finalParams;
  };

  const tempResult = {
    params: {},
    data: '',
  }

  const trimmedInput = inputString.trim()
  if (!trimmedInput) {
    return { params: {}, data: '' };
  }

  const addParam = (name, value) => {
    if (!tempResult.params[name]) {
      tempResult.params[name] = []
    }
    tempResult.params[name].push(value)
  }

  const wordRegex = /\S+/g
  let match

  while ((match = wordRegex.exec(trimmedInput)) !== null) {
    const word = match[0]

    if (word.startsWith('--')) {
      const paramPart = word.substring(2)
      const equalsIndex = paramPart.indexOf('=')
      if (equalsIndex !== -1) {
        const name = paramPart.substring(0, equalsIndex)
        const value = paramPart.substring(equalsIndex + 1)
        addParam(name, value)
      } else {
        addParam(paramPart, true)
      }
      continue
    }

    if (word.startsWith('-') && word.length > 1) {
      const flags = word.substring(1)
      for (const flag of flags) {
        const paramName = shortnameMap[flag] || flag
        addParam(paramName, true)
      }
      continue
    }

    tempResult.data = trimmedInput.substring(match.index)
    return {
        params: transformParams(tempResult.params),
        data: tempResult.data
    };
  }

  return {
    params: transformParams(tempResult.params),
    data: tempResult.data
  };
}

if (globalThis.test) {
  const runTests = () => {
    const deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b)
    const testCases = [
      {
        name: 'Empty string',
        input: '',
        map: {},
        expected: { params: {}, data: '' },
      },
      {
        name: 'Data only',
        input: 'some data here',
        map: {},
        expected: { params: {}, data: 'some data here' },
      },
      {
        name: 'Single long flag',
        input: '--verbose',
        map: {},
        expected: { params: { verbose: {} }, data: '' },
      },
      {
        name: 'Repeated long flag',
        input: '--verbose --verbose',
        map: {},
        expected: { params: { verbose: { count: 2 } }, data: '' },
      },
      {
        name: 'Long flag with value',
        input: '--file=test.txt',
        map: {},
        expected: { params: { file: { values: ['test.txt'] } }, data: '' },
      },
      {
        name: 'Multiple long flags with values',
        input: '--file=a.txt --file=b.txt',
        map: {},
        expected: { params: { file: { values: ['a.txt', 'b.txt'] } }, data: '' },
      },
      {
        name: 'Grouped short flags',
        input: '-vvf',
        map: {},
        expected: { params: { v: { count: 2 }, f: {} }, data: '' },
      },
      {
        name: 'Grouped short flags with shortname map',
        input: '-vf',
        map: { v: 'verbose', f: 'force' },
        expected: { params: { verbose: {}, force: {} }, data: '' },
      },
      {
        name: 'Mix of flags and data',
        input: '--force -v command --input=file.txt',
        map: { v: 'verbose' },
        expected: { params: { force: {}, verbose: {} }, data: 'command --input=file.txt' },
      },
      {
        name: 'Mix of all param types',
        input: '--file=a.txt --verbose --file=b.txt -f',
        map: { f: 'force' },
        expected: { params: { file: { values: ['a.txt', 'b.txt'] }, verbose: {}, force: {} }, data: '' },
      },
      {
        name: 'Mix of flag and value for same param',
        input: '--file=a.txt --file --file=b.txt',
        map: {},
        expected: { params: { file: { values: ['a.txt', 'b.txt'] } }, data: '' },
      },
      {
        name: 'No data, only options',
        input: '-f --long',
        map: {},
        expected: { params: { f: {}, long: {} }, data: '' },
      },
    ]

    let passed = 0
    testCases.forEach((tc, i) => {
      try {
        const result = parseCliString(tc.input, tc.map)
        if (!deepEqual(result, tc.expected)) {
          throw new Error(`\nExpected: ${JSON.stringify(tc.expected)}\nActual:   ${JSON.stringify(result)}`)
        }
        console.log(`✔ Test ${i + 1}: ${tc.name}`)
        passed++
      } catch (e) {
        console.error(`✖ Test ${i + 1}: ${tc.name} FAILED`, e.message)
      }
    })
    console.log(`\n${passed}/${testCases.length} tests passed.`)
  }
  runTests()
}
