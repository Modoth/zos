const xhr = new XMLHttpRequest()
xhr.open('GET', './defaultScript.js', false)
xhr.send(null)
let script
if (xhr.status === 200) {
  script = xhr.responseText
} else {
  console.error('Error fetching synchronously:', xhr.status, xhr.statusText)
  script = ''
}

export default {
  script,
  parameterInfo: {
    randomWalk: {
      type: 'number',
      default: 0.2,
      min: 0,
      max: 1,
      step: 0.05,
    },
  },
  parameter: { randomWalk: 0.2 },
}
