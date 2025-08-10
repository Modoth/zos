import mimeTypes from '../mimeTypes.js'
export default Object.entries(mimeTypes)
  .filter(([key, mimeType]) => {
    let [type, subtype] = mimeType.split('/')
    subtype = subtype.split('+').pop().replace(/^x-/, '')
    switch (true) {
      case type === 'text':
      case subtype === 'json':
      case subtype === 'json5':
      case subtype === 'xml':
      case subtype === 'sh':
      case subtype === 'mathematica':
      case subtype === 'yaml': {
        return true
      }
    }
  })
  .map(([key, mimeType]) => key)
  .sort()
  .concat([])
