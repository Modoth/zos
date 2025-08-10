import providers from './configs/providers.js'
import externalApps from './configs/externalApps.js'
import txtTypes from './configs/txtTypes.js'
import mediaTypes from './configs/mediaTypes.js'
import ai from './configs/ai.js'
import palette from './configs/palette.js'
import { imports as importsMap, default as modules } from './configs/modules.js'
import txtEditor from './configs/txteditor.js'
import mac from './configs/mac.js'

export const env = {
  mac,
}

const ENV_STORAGE_KEY = 'config_env_name'

let envName = globalThis.localStorage?.getItem?.(ENV_STORAGE_KEY) ?? null
export const setEnv = (env) => {
  if (!globalThis?.localStorage?.setItem) {
    throw 'Not supported.'
  }
  if (envName === env) {
    return
  }
  if (!env) {
    globalThis.localStorage.removeItem(ENV_STORAGE_KEY, env)
  } else {
    globalThis.localStorage.setItem(ENV_STORAGE_KEY, env)
  }
  window.location.reload()
}

export default {
  providers,
  externalApps,
  ai,
  palette,
  walls: [
    {
      provider: '笔记',
      relativePath: '/30.其他/广播.md',
    },
  ],
  txtTypes,
  modules,
  importsMap,
  mediaTypes,
  maxHistoryCount: 7,
  commitPath: (path, versionName) =>
    `/.commits${path}.versions/${versionName ?? ''}`,
  gbin: '/.gbin',
  txtEditor,
  envName,
  ...env[envName],
}
