import ItemResolver from './ItemResolver.js'
import ItemLoader from './ItemLoader.js'
import MdGenerator from './MdGenerator.js'

import ConfigCodeRenderer from './ConfigCodeRenderer.js'
import CodeRenderer from './CodeRenderer.js'

export default {
  plugins: [
    ItemResolver,
    ItemLoader,
    MdGenerator,
    ConfigCodeRenderer,
    CodeRenderer,
  ],
}
